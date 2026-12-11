import { DeleteOutlined, EditOutlined, MoreOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Dropdown, Input, Modal, Select, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useJamuraiColors } from '../../app/useJamuraiColors';
import { useEditor } from '../../state/editor';
import { useRepertoire } from '../../state/repertoire';
import { findTag, tagColor, tagCounts } from '../../state/tags';
import type { Track } from '../../state/tracks';

/** Colour of a tag in the current theme (undefined without a tag). */
export function useTagColor(name: string | null): string | undefined {
  const c = useJamuraiColors();
  const tags = useEditor((s) => s.tags);
  return tagColor(c.tags, tags, name);
}

export function TagDot({ color }: { color: string | undefined }) {
  return (
    <span
      className={`tag-dot${color ? '' : ' is-empty'}`}
      style={color ? { background: color } : undefined}
      aria-hidden="true"
    />
  );
}

/** Asks for a tag name: to create one or to rename one. */
function NameDialog({
  open,
  title,
  initial,
  okText,
  onOk,
  onClose,
}: {
  open: boolean;
  title: string;
  initial: string;
  okText: string;
  onOk: (name: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initial);
  const [prevOpen, setPrevOpen] = useState(open);
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) setValue(initial);
  }
  const ok = () => {
    if (!value.trim()) return;
    onOk(value);
    onClose();
  };
  return (
    <Modal
      open={open}
      title={title}
      okText={okText}
      cancelText={t('common.cancel')}
      okButtonProps={{ disabled: !value.trim() }}
      onOk={ok}
      onCancel={onClose}
      destroyOnHidden
    >
      <Input
        autoFocus
        value={value}
        maxLength={200}
        aria-label={t('tags.name')}
        onChange={(e) => setValue(e.target.value)}
        onPressEnter={ok}
      />
    </Modal>
  );
}

/** "Tags" row above the list: colour chips with their count, rename, delete, create. */
export function TagsBar() {
  const { t } = useTranslation();
  const c = useJamuraiColors();
  const tags = useEditor((s) => s.tags);
  const tracks = useEditor((s) => s.tracks);
  const { addTag, renameTag, deleteTag } = useEditor.getState();
  const counts = useMemo(() => tagCounts(tracks), [tracks]);
  const [dialog, setDialog] = useState<{ mode: 'new' } | { mode: 'rename'; name: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <div className="tags-bar" role="group" aria-labelledby="tags-title">
      <Typography.Text strong id="tags-title" className="tags-title">
        {t('tags.title')}
      </Typography.Text>
      {tags.length === 0 && (
        <Typography.Text type="secondary" className="tags-empty">
          {t('tags.empty')}
        </Typography.Text>
      )}
      {tags.map((name) => (
        <span key={name} className="tag-chip" style={{ borderColor: tagColor(c.tags, tags, name) }}>
          <TagDot color={tagColor(c.tags, tags, name)} />
          <span className="tag-chip-name">{name}</span>
          <span className="tag-chip-count" aria-label={t('tags.count', { count: counts.get(name) ?? 0 })}>
            {counts.get(name) ?? 0}
          </span>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'rename', icon: <EditOutlined />, label: t('tags.rename') },
                { key: 'delete', icon: <DeleteOutlined />, label: t('tags.delete'), danger: true },
              ],
              onClick: ({ key }) => (key === 'rename' ? setDialog({ mode: 'rename', name }) : setConfirmDelete(name)),
            }}
          >
            <Button
              type="text"
              size="small"
              className="tag-chip-menu"
              icon={<MoreOutlined />}
              aria-label={t('tags.options', { name })}
            />
          </Dropdown>
        </span>
      ))}
      <Button size="small" icon={<PlusOutlined />} onClick={() => setDialog({ mode: 'new' })}>
        {t('tags.new')}
      </Button>

      <NameDialog
        open={dialog !== null}
        title={dialog?.mode === 'rename' ? t('tags.renameTitle', { name: dialog.name }) : t('tags.newTitle')}
        okText={dialog?.mode === 'rename' ? t('tags.rename') : t('tags.create')}
        initial={dialog?.mode === 'rename' ? dialog.name : ''}
        onOk={(v) => (dialog?.mode === 'rename' ? renameTag(dialog.name, v) : addTag(v))}
        onClose={() => setDialog(null)}
      />
      <Modal
        open={confirmDelete !== null}
        title={t('tags.deleteTitle', { name: confirmDelete ?? '' })}
        okText={t('tags.delete')}
        okButtonProps={{ danger: true }}
        cancelText={t('common.cancel')}
        onOk={() => {
          if (confirmDelete) deleteTag(confirmDelete);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      >
        {t('tags.deleteHelp', { count: confirmDelete ? (counts.get(confirmDelete) ?? 0) : 0 })}
      </Modal>
    </div>
  );
}

/**
 * Tag of one row: pick one of this rehearsal's tags (with its colour), one
 * remembered from earlier rehearsals, or type a new name and press Enter.
 */
export function TagSelect({ track }: { track: Track }) {
  const { t } = useTranslation();
  const c = useJamuraiColors();
  const tags = useEditor((s) => s.tags);
  const setTag = useEditor((s) => s.setTag);
  const repertoire = useRepertoire((s) => s.tags);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const typed = search.trim();
  const remembered = repertoire.filter((r) => !findTag(tags, r));
  const isNew = typed && !findTag(tags, typed) && !findTag(remembered, typed);

  const option = (name: string, color: string | undefined) => ({
    value: name,
    label: (
      <span className="tag-option">
        <TagDot color={color} />
        {name}
      </span>
    ),
    name,
  });
  const options = [
    ...tags.map((s) => option(s, tagColor(c.tags, tags, s))),
    ...(remembered.length
      ? [
          {
            label: t('tags.remembered'),
            title: t('tags.remembered'),
            options: remembered.map((r) => option(r, undefined)),
          },
        ]
      : []),
  ];
  const create = () => {
    if (!isNew) return;
    setTag(track.id, typed);
    setSearch('');
    setOpen(false);
  };

  return (
    <Select
      className="track-tag"
      size="small"
      value={track.tag}
      placeholder={t('editor.tagPlaceholder')}
      aria-label={t('editor.tag')}
      allowClear
      options={options}
      searchValue={search}
      showSearch={{
        onSearch: setSearch,
        filterOption: (input, o) =>
          String((o as { name?: string })?.name ?? '')
            .toLowerCase()
            .includes(input.toLowerCase()),
      }}
      notFoundContent={null}
      open={open}
      onOpenChange={setOpen}
      onChange={(v: string | undefined) => {
        setTag(track.id, v ?? null);
        setSearch('');
      }}
      onInputKeyDown={(e) => {
        if (e.key === 'Enter' && isNew) {
          e.preventDefault();
          e.stopPropagation();
          create();
        }
      }}
      popupRender={(menu) => (
        <>
          {menu}
          {isNew ? (
            <Button
              type="text"
              block
              className="tag-create"
              icon={<PlusOutlined />}
              onMouseDown={(e) => e.preventDefault()}
              onClick={create}
            >
              {t('tags.createNamed', { name: typed })}
            </Button>
          ) : (
            <Typography.Text type="secondary" className="tag-create-hint">
              {t('tags.typeToCreate')}
            </Typography.Text>
          )}
        </>
      )}
    />
  );
}

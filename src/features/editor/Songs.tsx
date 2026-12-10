import { DeleteOutlined, EditOutlined, MoreOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Dropdown, Input, Modal, Select, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useJamuraiColors } from '../../app/useJamuraiColors';
import { useEditor } from '../../state/editor';
import { useRepertoire } from '../../state/repertoire';
import { findSong, songColor, songCounts } from '../../state/songs';
import type { Track } from '../../state/tracks';

/** Colour of a song in the current theme (undefined without a song). */
export function useSongColor(name: string | null): string | undefined {
  const c = useJamuraiColors();
  const songs = useEditor((s) => s.songs);
  return songColor(c.songs, songs, name);
}

export function SongDot({ color }: { color: string | undefined }) {
  return (
    <span
      className={`song-dot${color ? '' : ' is-empty'}`}
      style={color ? { background: color } : undefined}
      aria-hidden="true"
    />
  );
}

/** Asks for a song name: to create one or to rename one. */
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
        aria-label={t('songs.name')}
        onChange={(e) => setValue(e.target.value)}
        onPressEnter={ok}
      />
    </Modal>
  );
}

/** "Songs" row above the list: colour chips with their count, rename, delete, create. */
export function SongsBar() {
  const { t } = useTranslation();
  const c = useJamuraiColors();
  const songs = useEditor((s) => s.songs);
  const tracks = useEditor((s) => s.tracks);
  const { addSong, renameSong, deleteSong } = useEditor.getState();
  const counts = useMemo(() => songCounts(tracks), [tracks]);
  const [dialog, setDialog] = useState<{ mode: 'new' } | { mode: 'rename'; name: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <div className="songs-bar" role="group" aria-labelledby="songs-title">
      <Typography.Text strong id="songs-title" className="songs-title">
        {t('songs.title')}
      </Typography.Text>
      {songs.length === 0 && (
        <Typography.Text type="secondary" className="songs-empty">
          {t('songs.empty')}
        </Typography.Text>
      )}
      {songs.map((name) => (
        <span key={name} className="song-chip" style={{ borderColor: songColor(c.songs, songs, name) }}>
          <SongDot color={songColor(c.songs, songs, name)} />
          <span className="song-chip-name">{name}</span>
          <span className="song-chip-count" aria-label={t('songs.count', { count: counts.get(name) ?? 0 })}>
            {counts.get(name) ?? 0}
          </span>
          <Dropdown
            trigger={['click']}
            menu={{
              items: [
                { key: 'rename', icon: <EditOutlined />, label: t('songs.rename') },
                { key: 'delete', icon: <DeleteOutlined />, label: t('songs.delete'), danger: true },
              ],
              onClick: ({ key }) => (key === 'rename' ? setDialog({ mode: 'rename', name }) : setConfirmDelete(name)),
            }}
          >
            <Button
              type="text"
              size="small"
              className="song-chip-menu"
              icon={<MoreOutlined />}
              aria-label={t('songs.options', { name })}
            />
          </Dropdown>
        </span>
      ))}
      <Button size="small" icon={<PlusOutlined />} onClick={() => setDialog({ mode: 'new' })}>
        {t('songs.new')}
      </Button>

      <NameDialog
        open={dialog !== null}
        title={dialog?.mode === 'rename' ? t('songs.renameTitle', { name: dialog.name }) : t('songs.newTitle')}
        okText={dialog?.mode === 'rename' ? t('songs.rename') : t('songs.create')}
        initial={dialog?.mode === 'rename' ? dialog.name : ''}
        onOk={(v) => (dialog?.mode === 'rename' ? renameSong(dialog.name, v) : addSong(v))}
        onClose={() => setDialog(null)}
      />
      <Modal
        open={confirmDelete !== null}
        title={t('songs.deleteTitle', { name: confirmDelete ?? '' })}
        okText={t('songs.delete')}
        okButtonProps={{ danger: true }}
        cancelText={t('common.cancel')}
        onOk={() => {
          if (confirmDelete) deleteSong(confirmDelete);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      >
        {t('songs.deleteHelp', { count: confirmDelete ? (counts.get(confirmDelete) ?? 0) : 0 })}
      </Modal>
    </div>
  );
}

/**
 * Song of one row: pick one of this rehearsal's songs (with its colour), one
 * remembered from earlier rehearsals, or type a new name and press Enter.
 */
export function SongSelect({ track }: { track: Track }) {
  const { t } = useTranslation();
  const c = useJamuraiColors();
  const songs = useEditor((s) => s.songs);
  const setTag = useEditor((s) => s.setTag);
  const repertoire = useRepertoire((s) => s.tags);
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const typed = search.trim();
  const remembered = repertoire.filter((r) => !findSong(songs, r));
  const isNew = typed && !findSong(songs, typed) && !findSong(remembered, typed);

  const option = (name: string, color: string | undefined) => ({
    value: name,
    label: (
      <span className="song-option">
        <SongDot color={color} />
        {name}
      </span>
    ),
    name,
  });
  const options = [
    ...songs.map((s) => option(s, songColor(c.songs, songs, s))),
    ...(remembered.length
      ? [
          {
            label: t('songs.remembered'),
            title: t('songs.remembered'),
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
              className="song-create"
              icon={<PlusOutlined />}
              onMouseDown={(e) => e.preventDefault()}
              onClick={create}
            >
              {t('songs.createNamed', { name: typed })}
            </Button>
          ) : (
            <Typography.Text type="secondary" className="song-create-hint">
              {t('songs.typeToCreate')}
            </Typography.Text>
          )}
        </>
      )}
    />
  );
}

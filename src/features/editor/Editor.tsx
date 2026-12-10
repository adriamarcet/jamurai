import { RedoOutlined, UndoOutlined } from '@ant-design/icons';
import { useJamuraiColors } from '../../app/useJamuraiColors';
import { songColor } from '../../state/songs';
import { Alert, Button, Checkbox, Empty, Popconfirm, Select, Tooltip, Typography } from 'antd';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { filtered, hasEdits, useEditor } from '../../state/editor';
import { heads, numbering } from '../../state/tracks';
import { Overview } from './Overview';
import { SongDot, SongsBar } from './Songs';
import { RemovedTracks } from './RemovedTracks';
import { TrackRow } from './TrackRow';
import { recutWithCurrentSettings } from './useEditorSync';
import { useShortcuts } from './useShortcuts';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function Editor() {
  const { t } = useTranslation();
  const tracks = useEditor((s) => s.tracks);
  const filter = useEditor((s) => s.filter);
  const stale = useEditor((s) => s.stale);
  const canUndo = useEditor((s) => s.history.past.length > 0);
  const canRedo = useEditor((s) => s.history.future.length > 0);
  const edited = useEditor(hasEdits);
  const { undo, redo, resetAll, setFilter } = useEditor.getState();
  useShortcuts(true);

  const kept = heads(tracks);
  const list = filtered(tracks, filter);
  const nums = numbering(tracks);
  const isFiltering = filter.tag !== null || filter.favoritesOnly;
  const songs = useEditor((s) => s.songs);
  const c = useJamuraiColors();
  const mod = isMac ? '⌘' : 'Ctrl+';

  return (
    <section className="editor" aria-labelledby="editor-title">
      <div className="section-head">
        <Typography.Title level={3} id="editor-title">
          {t('editor.title', { count: kept.length })}
        </Typography.Title>
        <div className="editor-history">
          <Tooltip title={`${t('editor.undo')} (${mod}Z)`}>
            <Button icon={<UndoOutlined />} disabled={!canUndo} onClick={undo} aria-label={t('editor.undo')} />
          </Tooltip>
          <Tooltip title={`${t('editor.redo')} (${mod}⇧Z)`}>
            <Button icon={<RedoOutlined />} disabled={!canRedo} onClick={redo} aria-label={t('editor.redo')} />
          </Tooltip>
          <Popconfirm
            title={t('editor.resetConfirm')}
            okText={t('editor.reset')}
            cancelText={t('common.cancel')}
            onConfirm={resetAll}
            disabled={!edited}
          >
            <Button disabled={!edited}>{t('editor.reset')}</Button>
          </Popconfirm>
        </div>
      </div>

      {stale && (
        <Alert
          type="warning"
          showIcon
          title={t('editor.staleTitle')}
          description={t('editor.staleHelp')}
          action={
            <Popconfirm
              title={t('editor.recutConfirm')}
              okText={t('editor.recut')}
              cancelText={t('common.cancel')}
              onConfirm={recutWithCurrentSettings}
            >
              <Button size="small">{t('editor.recut')}</Button>
            </Popconfirm>
          }
        />
      )}

      <Overview>
        <LinkNotice />
      </Overview>

      <SongsBar />

      <div className="editor-filters">
        <Select
          allowClear
          className="filter-tag"
          placeholder={t('editor.filterTag')}
          aria-label={t('editor.filterTag')}
          value={filter.tag}
          options={songs.map((x) => ({
            value: x,
            label: (
              <span className="song-option">
                <SongDot color={songColor(c.songs, songs, x)} />
                {x}
              </span>
            ),
          }))}
          onChange={(v) => setFilter({ tag: v ?? null })}
          disabled={songs.length === 0}
        />
        <Checkbox checked={filter.favoritesOnly} onChange={(e) => setFilter({ favoritesOnly: e.target.checked })}>
          {t('editor.onlyFavorites')}
        </Checkbox>
        <Typography.Text type="secondary" className="editor-keys">
          {t('editor.keys')}
        </Typography.Text>
      </div>

      {list.length === 0 && isFiltering ? (
        <Empty description={t('editor.noMatch')}>
          <Button onClick={() => setFilter({ tag: null, favoritesOnly: false })}>{t('editor.clearFilter')}</Button>
        </Empty>
      ) : (
        <div className="track-list">
          {list.map((track) => (
            <TrackRow key={track.id} track={track} n={nums.get(track.id)!} />
          ))}
        </div>
      )}

      <RemovedTracks />
    </section>
  );
}

/** While a join is being built: what it holds so far, in order, and "Done". Esc ends it too. */
function LinkNotice() {
  const { t } = useTranslation();
  const linking = useEditor((s) => s.linking);
  const stop = useEditor((s) => s.stopLinking);
  useEffect(() => {
    if (!linking) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') stop();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [linking, stop]);
  if (!linking) return null;
  return (
    <Alert
      className="link-notice"
      type="info"
      showIcon
      role="status"
      title={t('editor.linking', { order: linking.labels.join(' → ') })}
      description={t(linking.labels.length > 1 ? 'editor.linkingMore' : 'editor.linkingHelp')}
      action={
        <Button size="small" type="primary" onClick={stop}>
          {t('editor.linkFinish')}
        </Button>
      }
    />
  );
}

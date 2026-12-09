import { CaretRightFilled, PauseOutlined, StarFilled, StarOutlined } from '@ant-design/icons';
import { App, AutoComplete, Button, Checkbox, Input, Tooltip, Typography } from 'antd';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatClock } from '../../lib/time';
import { useEditor } from '../../state/editor';
import { usePlayback } from '../../state/playback';
import { useRepertoire } from '../../state/repertoire';
import type { Track } from '../../state/tracks';
import { TrackWave } from './TrackWave';

export function useTrackLabel() {
  const { t } = useTranslation();
  return (track: Track, n: number) =>
    track.name || track.tag || t('editor.untitled', { n: String(n).padStart(2, '0') });
}

/** Text input that saves on Enter and when leaving the field (bug: blur did not save). */
function NameField({ track, placeholder }: { track: Track; placeholder: string }) {
  const { t } = useTranslation();
  const rename = useEditor((s) => s.rename);
  const [value, setValue] = useState(track.name);
  const [prev, setPrev] = useState(track.name);
  if (prev !== track.name) {
    setPrev(track.name);
    setValue(track.name);
  }
  const save = () => rename(track.id, value);
  return (
    <Input
      className="track-name"
      variant="borderless"
      value={value}
      placeholder={placeholder}
      aria-label={t('editor.name')}
      onChange={(e) => setValue(e.target.value)}
      onBlur={save}
      onPressEnter={(e) => {
        save();
        e.currentTarget.blur();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setValue(track.name);
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function TagField({ track }: { track: Track }) {
  const { t } = useTranslation();
  const setTag = useEditor((s) => s.setTag);
  const repertoire = useRepertoire((s) => s.tags);
  const [value, setValue] = useState(track.tag ?? '');
  const [prev, setPrev] = useState(track.tag);
  if (prev !== track.tag) {
    setPrev(track.tag);
    setValue(track.tag ?? '');
  }
  const options = useMemo(() => repertoire.map((r) => ({ value: r })), [repertoire]);
  const save = (v: string) => {
    if ((v.trim() || null) !== track.tag) setTag(track.id, v);
  };
  return (
    <AutoComplete
      className="track-tag"
      size="small"
      value={value}
      options={options}
      placeholder={t('editor.tagPlaceholder')}
      aria-label={t('editor.tag')}
      allowClear
      showSearch={{
        filterOption: (input, o) =>
          String(o?.value ?? '')
            .toLowerCase()
            .includes(input.toLowerCase()),
      }}
      onChange={setValue}
      onSelect={(v: string) => {
        setValue(v);
        save(v);
      }}
      onClear={() => save('')}
      onBlur={() => save(value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') save(value);
      }}
    />
  );
}

export function TrackRow({ track, n }: { track: Track; n: number }) {
  const { t } = useTranslation();
  const label = useTrackLabel()(track, n);
  const active = useEditor((s) => s.activeId === track.id);
  const { toggleFavorite, remove, split, resetTrim, setFade, setActive } = useEditor.getState();
  const { message } = App.useApp();
  const removeWithUndo = () => {
    remove(track.id);
    const key = `removed-${track.id}`;
    void message.open({
      key,
      type: 'info',
      duration: 6,
      content: (
        <span className="toast-undo">
          {t('editor.removedToast', { name: label })}
          <Button
            size="small"
            type="link"
            onClick={() => {
              useEditor.getState().undo();
              message.destroy(key);
            }}
          >
            {t('editor.undo')}
          </Button>
        </span>
      ),
    });
  };
  const playing = usePlayback((s) => s.playing && s.trackId === track.id);
  const position = usePlayback((s) => (s.trackId === track.id ? s.position : null));
  const toggle = usePlayback((s) => s.toggle);
  const length = track.end - track.start;
  const canSplit = position !== null && position - track.start >= 0.5 && track.end - position >= 0.5;
  const trimmed = track.start !== track.origStart || track.end !== track.origEnd;

  return (
    <article
      id={`track-${track.id}`}
      className={`track-row${active ? ' is-active' : ''}`}
      aria-label={label}
      aria-current={active || undefined}
      onFocusCapture={() => setActive(track.id)}
    >
      <div className="track-num" aria-hidden="true">
        {String(n).padStart(2, '0')}
      </div>
      <div className="track-meta">
        <div className="track-title">
          <NameField track={track} placeholder={label} />
          <Tooltip title={track.favorite ? t('editor.unfavorite') : t('editor.favorite')}>
            <Button
              type="text"
              size="small"
              className={`track-star${track.favorite ? ' is-on' : ''}`}
              aria-pressed={track.favorite}
              aria-label={t('editor.favorite')}
              icon={track.favorite ? <StarFilled /> : <StarOutlined />}
              onClick={() => toggleFavorite(track.id)}
            />
          </Tooltip>
        </div>
        <TagField track={track} />
      </div>
      <TrackWave track={track} label={label} />
      <div className="track-time">
        <Button
          shape="circle"
          type={playing ? 'primary' : 'default'}
          icon={playing ? <PauseOutlined /> : <CaretRightFilled />}
          aria-label={playing ? t('editor.pause', { track: label }) : t('editor.play', { track: label })}
          onClick={() => toggle(track.id)}
        />
        <div>
          <Typography.Text strong className="track-clock">
            {position !== null
              ? `${formatClock(position - track.start)} / ${formatClock(length)}`
              : formatClock(length)}
          </Typography.Text>
          <Typography.Text type="secondary" className="track-clock-label">
            {position !== null ? (playing ? t('editor.playing') : t('editor.paused')) : t('editor.whenSaved')}
          </Typography.Text>
        </div>
      </div>
      <div className="track-actions">
        <Tooltip title={canSplit ? undefined : t('editor.splitHelp')}>
          <Button size="small" disabled={!canSplit} onClick={() => position !== null && split(track.id, position)}>
            {t('editor.split')}
          </Button>
        </Tooltip>
        <Button size="small" disabled={!trimmed} onClick={() => resetTrim(track.id)}>
          {t('editor.resetTrim')}
        </Button>
        <Checkbox checked={track.fadeIn} onChange={(e) => setFade(track.id, 'fadeIn', e.target.checked)}>
          {t('editor.fadeIn')}
        </Checkbox>
        <Checkbox checked={track.fadeOut} onChange={(e) => setFade(track.id, 'fadeOut', e.target.checked)}>
          {t('editor.fadeOut')}
        </Checkbox>
        <Button size="small" type="text" danger onClick={removeWithUndo}>
          {t('editor.remove')}
        </Button>
      </div>
    </article>
  );
}

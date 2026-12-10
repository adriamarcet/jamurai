import {
  CaretRightFilled,
  DisconnectOutlined,
  LinkOutlined,
  PauseOutlined,
  ScissorOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons';
import { App, AutoComplete, Button, Checkbox, Dropdown, Input, Tooltip, Typography } from 'antd';
import { Fragment, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useJamuraiColors } from '../../app/useJamuraiColors';
import { formatClock } from '../../lib/time';
import { useEditor } from '../../state/editor';
import { usePlayback } from '../../state/playback';
import { useRepertoire } from '../../state/repertoire';
import { brokenLink, chainLength, MIN_TRACK_SEC, segmentsOf, toAbsolute, type Track } from '../../state/tracks';
import { JoinWave, segmentColor, TrackWave } from './TrackWave';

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

/** Link button: start a join, add this row to the join being built, or fix a broken link. */
function LinkButton({ track, label, broken }: { track: Track; label: string; broken: Track | null }) {
  const { t } = useTranslation();
  const linking = useEditor((s) => s.linking);
  const { startLinking, stopLinking, addToLink, restore, unlinkAfter } = useEditor.getState();
  const isSource = linking?.headId === track.id;

  if (broken && !linking) {
    const missing = `${formatClock(broken.start)}–${formatClock(broken.end)}`;
    const tail = segmentsOf(useEditor.getState().tracks, track.id).at(-1)!;
    return (
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            { key: 'restore', label: t('editor.brokenRestore') },
            { key: 'relink', label: t('editor.brokenRelink') },
            { key: 'clear', label: t('editor.brokenClear'), danger: true },
          ],
          onClick: ({ key }) => {
            if (key === 'restore') restore(broken.id);
            else if (key === 'relink') startLinking(track.id, label);
            else unlinkAfter(tail.id);
          },
        }}
      >
        <Tooltip title={t('editor.brokenHelp', { range: missing })}>
          <Button
            type="text"
            size="small"
            danger
            className="track-link is-broken"
            icon={<DisconnectOutlined />}
            aria-label={t('editor.brokenLink', { track: label, range: missing })}
          />
        </Tooltip>
      </Dropdown>
    );
  }

  const text = !linking
    ? t('editor.linkStart', { track: label })
    : isSource
      ? t('editor.linkDone')
      : t('editor.linkAdd', { track: label });
  return (
    <Tooltip title={text}>
      <Button
        type={isSource ? 'primary' : 'text'}
        size="small"
        className={`track-link${linking && !isSource ? ' is-target' : ''}`}
        icon={<LinkOutlined />}
        aria-label={text}
        aria-pressed={isSource}
        onClick={() => {
          if (!linking) startLinking(track.id, label);
          else if (isSource) stopLinking();
          else addToLink(track.id, label);
        }}
      />
    </Tooltip>
  );
}

/** Chips of the segments of a join, scissors between them, "Separate all". */
function Parts({
  head,
  segments,
  selected,
  onSelect,
  onRemovePart,
}: {
  head: Track;
  segments: Track[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onRemovePart: (seg: Track, i: number) => void;
}) {
  const { t } = useTranslation();
  const c = useJamuraiColors();
  const { unlinkAfter, separateAll } = useEditor.getState();
  const i = segments.findIndex((s) => s.id === selected);
  return (
    <div className="track-parts" role="group" aria-label={t('editor.parts', { count: segments.length })}>
      {segments.map((s, k) => (
        <Fragment key={s.id}>
          <Button
            size="small"
            className="part-chip"
            type={selected === s.id ? 'primary' : 'default'}
            aria-pressed={selected === s.id}
            aria-label={t('editor.part', { n: k + 1, range: `${formatClock(s.start)}–${formatClock(s.end)}` })}
            onClick={() => onSelect(selected === s.id ? null : s.id)}
          >
            <span className="part-dot" style={{ background: segmentColor(c, k) }} aria-hidden="true" />
            {k + 1}
          </Button>
          {k < segments.length - 1 && (
            <Tooltip title={t('editor.cutBetween', { a: k + 1, b: k + 2 })}>
              <Button
                size="small"
                type="text"
                className="part-cut"
                icon={<ScissorOutlined />}
                aria-label={t('editor.cutBetween', { a: k + 1, b: k + 2 })}
                onClick={() => unlinkAfter(s.id)}
              />
            </Tooltip>
          )}
        </Fragment>
      ))}
      <Button size="small" type="text" onClick={() => separateAll(head.id)}>
        {t('editor.separateAll')}
      </Button>
      {i >= 0 && (
        <Button size="small" type="text" danger onClick={() => onRemovePart(segments[i]!, i)}>
          {t('editor.removePart', { n: i + 1 })}
        </Button>
      )}
      <Typography.Text type="secondary" className="part-help">
        {i >= 0 ? t('editor.partTrimHelp', { n: i + 1 }) : t('editor.partsHelp')}
      </Typography.Text>
    </div>
  );
}

export function TrackRow({ track, n }: { track: Track; n: number }) {
  const { t } = useTranslation();
  const label = useTrackLabel()(track, n);
  const colors = useJamuraiColors();
  const active = useEditor((s) => s.activeId === track.id);
  const linkingThis = useEditor((s) => s.linking?.headId === track.id);
  const tracks = useEditor((s) => s.tracks);
  const segments = useMemo(() => segmentsOf(tracks, track.id), [tracks, track.id]);
  const broken = useMemo(() => brokenLink(tracks, track.id), [tracks, track.id]);
  const joined = segments.length > 1;
  const [selected, setSelected] = useState<string | null>(null);
  const seg = joined ? (segments.find((s) => s.id === selected) ?? null) : track;
  const { toggleFavorite, remove, removeSegment, split, resetTrim, setFade, setActive } = useEditor.getState();
  const { message } = App.useApp();
  const withUndo = (key: string, name: string) => {
    void message.open({
      key,
      type: 'info',
      duration: 6,
      content: (
        <span className="toast-undo">
          {t('editor.removedToast', { name })}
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
  const removeWithUndo = () => {
    remove(track.id);
    withUndo(`removed-${track.id}`, label);
  };
  const removePart = (s: Track, i: number) => {
    setSelected(null);
    removeSegment(s.id);
    withUndo(`removed-${s.id}`, t('editor.partOf', { n: i + 1, track: label }));
  };
  const playing = usePlayback((s) => s.playing && s.trackId === track.id);
  const position = usePlayback((s) => (s.trackId === track.id ? s.position : null));
  const toggle = usePlayback((s) => s.toggle);
  const length = chainLength(segments);
  const at = position !== null ? toAbsolute(segments, position) : null;
  const canSplit = !!at && at.at - at.seg.start >= MIN_TRACK_SEC && at.seg.end - at.at >= MIN_TRACK_SEC;
  const trimmed = segments.some((s) => s.start !== s.origStart || s.end !== s.origEnd);

  return (
    <article
      id={`track-${track.id}`}
      className={`track-row${active ? ' is-active' : ''}${linkingThis ? ' is-linking' : ''}${joined ? ' is-joined' : ''}`}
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
          <LinkButton track={track} label={label} broken={broken} />
        </div>
        <TagField track={track} />
      </div>
      <div className="track-wave-area">
        {joined && (
          <Parts
            head={track}
            segments={segments}
            selected={selected}
            onSelect={setSelected}
            onRemovePart={removePart}
          />
        )}
        {seg ? (
          <TrackWave
            key={seg.id}
            track={seg}
            head={track}
            segments={segments}
            label={joined ? t('editor.partOf', { n: segments.indexOf(seg) + 1, track: label }) : label}
            color={joined ? segmentColor(colors, segments.indexOf(seg)) : undefined}
          />
        ) : (
          <JoinWave head={track} segments={segments} label={label} />
        )}
      </div>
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
            {position !== null ? `${formatClock(position)} / ${formatClock(length)}` : formatClock(length)}
          </Typography.Text>
          <Typography.Text type="secondary" className="track-clock-label">
            {position !== null ? (playing ? t('editor.playing') : t('editor.paused')) : t('editor.whenSaved')}
          </Typography.Text>
        </div>
      </div>
      <div className="track-actions">
        <Tooltip title={canSplit ? undefined : t('editor.splitHelp')}>
          <Button size="small" disabled={!canSplit} onClick={() => at && split(at.seg.id, at.at)}>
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

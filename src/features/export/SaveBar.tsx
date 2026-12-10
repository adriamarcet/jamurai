import {
  DownloadOutlined,
  DownOutlined,
  FolderOpenOutlined,
  InfoCircleOutlined,
  SettingOutlined,
  UpOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  Checkbox,
  DatePicker,
  Drawer,
  Input,
  Progress,
  Radio,
  Segmented,
  Space,
  Tooltip,
  Tree,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useSyncExternalStore, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { planTree, type Numbering } from '../../export/naming';
import type { Bitrate } from '../../export/render';
import { formatBytes } from '../../lib/format';
import { formatClock } from '../../lib/time';
import { useExport } from '../../state/exporter';
import { downloadProject, useSavePlan } from './useSavePlan';

const BITRATES: Bitrate[] = [128, 192, 320];
const NARROW = '(max-width: 719px)';

function useNarrow() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(NARROW);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}

type Plan = ReturnType<typeof useSavePlan>;

/** "Names ▾": numbering, prefix, song in the name, favorite text, main folder. */
function NamesPanel({ p }: { p: Plan }) {
  const { t } = useTranslation();
  const { ex } = p;
  const first = p.plan[0]?.path ?? '';
  return (
    <div className="names-panel">
      <div className="names-field">
        <span className="export-label" id="names-numbering">
          {t('names.numbering')}
        </span>
        <Radio.Group
          aria-labelledby="names-numbering"
          value={ex.numbering}
          onChange={(e) => ex.set({ numbering: e.target.value as Numbering })}
          options={(['none', 'rehearsal', 'song'] as const).map((v) => ({ value: v, label: t(`names.number.${v}`) }))}
          className="names-numbering"
        />
      </div>
      <div className="names-field">
        <label className="export-label" htmlFor="names-prefix">
          {t('names.prefix')}
        </label>
        <Space.Compact block>
          <Input
            id="names-prefix"
            value={ex.prefix ?? p.date}
            placeholder={t('names.none')}
            onChange={(e) => ex.set({ prefix: e.target.value })}
          />
          <Button disabled={ex.prefix === null} onClick={() => ex.set({ prefix: null })}>
            {t('names.useDate')}
          </Button>
        </Space.Compact>
        <Checkbox checked={ex.addSong} onChange={(e) => ex.set({ addSong: e.target.checked })}>
          {t('names.addSong')}
        </Checkbox>
      </div>
      <div className="names-field">
        <label className="export-label" htmlFor="names-favorite">
          {t('names.favoriteText')}
        </label>
        <Input
          id="names-favorite"
          value={ex.favoriteText ?? t('export.favoriteWord')}
          placeholder={t('names.none')}
          onChange={(e) => ex.set({ favoriteText: e.target.value })}
        />
        <label className="export-label" htmlFor="names-root">
          {t('names.rootFolder')}
        </label>
        <Input
          id="names-root"
          value={ex.rootFolder}
          placeholder={t('names.none')}
          onChange={(e) => ex.set({ rootFolder: e.target.value })}
        />
      </div>
      <div className="names-field">
        <Typography.Text type="secondary" className="names-example">
          {first ? t('names.example', { name: first }) : t('export.nothing')}
        </Typography.Text>
        <Button size="small" onClick={ex.resetNames}>
          {t('names.reset')}
        </Button>
      </div>
    </div>
  );
}

/** Every option of the bar (inline on wide screens, in a drawer on phones). */
function Options({
  p,
  stacked,
  namesOpen,
  onToggleNames,
}: {
  p: Plan;
  stacked?: boolean;
  namesOpen: boolean;
  onToggleNames: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { ex, info, wavShape } = p;
  if (!info || !wavShape) return null;
  return (
    <div className={`save-options${stacked ? ' is-stacked' : ''}`}>
      <Segmented
        size="small"
        aria-label={t('export.format')}
        value={ex.format}
        onChange={(v) => ex.set({ format: v as 'wav' | 'mp3' })}
        options={[
          { value: 'wav', label: t('export.wav') },
          { value: 'mp3', label: 'MP3' },
        ]}
      />
      {ex.format === 'mp3' ? (
        <Segmented
          size="small"
          aria-label={t('export.bitrate')}
          value={ex.bitrate}
          onChange={(v) => ex.set({ bitrate: v as Bitrate })}
          options={BITRATES.map((b) => ({ value: b, label: String(b) }))}
        />
      ) : (
        <Tooltip
          trigger={['hover', 'focus']}
          title={t('export.wavHelp', {
            bits: info.encoding === 'float' ? t('export.float') : `${wavShape.bitDepth} bit`,
            rate: (info.sampleRate / 1000).toLocaleString(i18n.language),
          })}
        >
          <Typography.Text type="secondary" className="save-quality" tabIndex={0}>
            {info.encoding === 'float' ? t('export.float') : `${wavShape.bitDepth} bit`}
          </Typography.Text>
        </Tooltip>
      )}
      <span className="export-inline">
        <Checkbox checked={p.normalize} onChange={(e) => ex.setNormalize(e.target.checked)}>
          {t('export.normalize')}
        </Checkbox>
        <Tooltip
          trigger={['hover', 'focus']}
          title={
            <ul className="tooltip-list">
              {(t('export.normalizeHelp', { returnObjects: true }) as string[]).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          }
        >
          <InfoCircleOutlined className="export-info" aria-label={t('export.normalizeWhat')} tabIndex={0} />
        </Tooltip>
      </span>
      <Checkbox
        checked={ex.favoritesOnly && p.hasFavorites}
        disabled={!p.hasFavorites}
        onChange={(e) => ex.set({ favoritesOnly: e.target.checked })}
      >
        {t('export.favoritesOnly')}
      </Checkbox>
      <Checkbox checked={ex.folderPerTag} onChange={(e) => ex.set({ folderPerTag: e.target.checked })}>
        {t('export.folderPerTag')}
      </Checkbox>
      <Button
        size="small"
        aria-expanded={namesOpen}
        aria-controls="save-names"
        icon={namesOpen ? <UpOutlined /> : <DownOutlined />}
        iconPlacement="end"
        onClick={onToggleNames}
      >
        {t('export.names')}
      </Button>
      <DatePicker
        size="small"
        className="save-date"
        aria-label={t('export.date')}
        allowClear={false}
        value={dayjs(p.date)}
        format="YYYY-MM-DD"
        placement="topRight"
        onChange={(d) => ex.setDate(d ? d.format('YYYY-MM-DD') : null)}
      />
    </div>
  );
}

/** Preview of the files and the other ways to save, opened by the arrow of Save ZIP. */
function MorePanel({ p, onDone }: { p: Plan; onDone: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="save-more" id="save-more">
      <Typography.Text strong>{t('export.preview', { name: p.name })}</Typography.Text>
      <div className="save-tree">
        {p.plan.length ? (
          <Tree showLine showIcon={false} selectable={false} defaultExpandAll treeData={planTree(p.plan, p.name)} />
        ) : (
          <Typography.Text type="secondary">{t('export.nothing')}</Typography.Text>
        )}
      </div>
      <div className="save-more-actions">
        {p.canFolder && (
          <Button
            icon={<FolderOpenOutlined />}
            disabled={!p.plan.length}
            onClick={() => {
              onDone();
              void p.save('folder');
            }}
          >
            {t('export.saveFolder')}
          </Button>
        )}
        <Tooltip trigger={['hover', 'focus']} title={t('sessions.downloadHelp')}>
          <Button icon={<DownloadOutlined />} onClick={downloadProject}>
            {t('sessions.download')}
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}

/** Save ZIP, with an arrow that opens (upwards, right above it) the preview and the other ways to save. */
function SaveButton({ p, open, onToggle }: { p: Plan; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation();
  return (
    <Space.Compact className="save-button">
      <Button type="primary" disabled={!p.plan.length} onClick={() => void p.save('zip')}>
        {t('export.saveZip')}
      </Button>
      <Button
        type="primary"
        icon={open ? <DownOutlined /> : <UpOutlined />}
        aria-label={t('export.more')}
        aria-expanded={open}
        aria-controls="save-more"
        className="save-button-arrow"
        onClick={onToggle}
      />
    </Space.Compact>
  );
}

function Running() {
  const { t } = useTranslation();
  const run = useExport((s) => s.run);
  const cancel = useExport((s) => s.cancel);
  if (run.status !== 'running') return null;
  return (
    <div className="save-running" aria-live="polite" aria-busy="true">
      <Typography.Text strong ellipsis className="save-running-path">
        {t('export.running', { path: run.path })}
      </Typography.Text>
      <Progress percent={Math.floor(run.ratio * 100)} status="active" aria-label={t('export.runningLabel')} />
      <Typography.Text type="secondary" className="save-running-time">
        {run.remainingSec !== null ? t('analysis.remaining', { time: formatClock(run.remainingSec) }) : ''}
      </Typography.Text>
      <Button danger onClick={cancel}>
        {t('export.cancel')}
      </Button>
    </div>
  );
}

function Outcome() {
  const { t } = useTranslation();
  const run = useExport((s) => s.run);
  const dismiss = useExport((s) => s.dismiss);
  if (run.status === 'done') {
    const key =
      run.target === 'zip' ? 'export.doneZip' : run.target === 'file' ? 'export.doneFile' : 'export.doneFolder';
    return (
      <Alert
        role="status"
        type="success"
        showIcon
        closable={{ onClose: dismiss }}
        title={t(key, { count: run.count, name: run.name })}
        description={run.target !== 'folder' ? t('export.doneZipHelp') : undefined}
      />
    );
  }
  if (run.status === 'cancelled')
    return <Alert role="status" type="info" showIcon closable={{ onClose: dismiss }} title={t('export.cancelled')} />;
  if (run.status === 'error') {
    return (
      <Alert
        role="alert"
        type="error"
        showIcon
        closable={{ onClose: dismiss }}
        title={t('export.error')}
        description={t('export.errorHelp', { message: run.message })}
      />
    );
  }
  return null;
}

/** Fixed bar at the bottom with what will be saved, its options and Save ZIP. */
export function SaveBar() {
  const { t, i18n } = useTranslation();
  const p = useSavePlan();
  const narrow = useNarrow();
  const [drawer, setDrawer] = useState(false);
  const [panel, setPanel] = useState<'names' | 'more' | null>(null);
  const toggle = (which: 'names' | 'more') => setPanel((cur) => (cur === which ? null : which));
  if (!p.file || !p.info) return null;

  const summary = t('export.barSummary', {
    count: p.plan.length,
    duration: formatClock(p.seconds),
    size: formatBytes(p.size, i18n.language),
  });

  return (
    <section
      className="save-bar"
      aria-label={t('export.title')}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && panel) setPanel(null);
      }}
    >
      <Outcome />
      {/* Panels unfold upwards, inside the bar, right above their buttons. */}
      {!p.running && panel === 'names' && !narrow && (
        <div className="save-panel is-names" id="save-names">
          <NamesPanel p={p} />
        </div>
      )}
      {!p.running && panel === 'more' && (
        <div className="save-panel is-more">
          <MorePanel p={p} onDone={() => setPanel(null)} />
        </div>
      )}
      {p.running ? (
        <Running />
      ) : (
        <div className="save-bar-row">
          <Typography.Text className="save-summary">{summary}</Typography.Text>
          {narrow ? (
            <Button className="save-options-button" icon={<SettingOutlined />} onClick={() => setDrawer(true)}>
              {t('export.options')}
            </Button>
          ) : (
            <Options p={p} namesOpen={panel === 'names'} onToggleNames={() => toggle('names')} />
          )}
          <SaveButton p={p} open={panel === 'more'} onToggle={() => toggle('more')} />
        </div>
      )}
      {narrow && (
        <Drawer
          open={drawer}
          placement="bottom"
          size="auto"
          title={t('export.title')}
          onClose={() => setDrawer(false)}
          className="save-drawer"
        >
          <Options p={p} stacked namesOpen={panel === 'names'} onToggleNames={() => toggle('names')} />
          {panel === 'names' && (
            <div className="save-panel is-names" id="save-names">
              <NamesPanel p={p} />
            </div>
          )}
        </Drawer>
      )}
    </section>
  );
}

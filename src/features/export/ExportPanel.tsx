import { FolderOpenOutlined, InfoCircleOutlined } from '@ant-design/icons';
import {
  Alert,
  Button,
  Checkbox,
  Collapse,
  DatePicker,
  Progress,
  Segmented,
  Select,
  Tooltip,
  Tree,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { canSaveToFolder, pickDestination, type SaveTarget } from '../../export/exportClient';
import { buildPlan, isoDate, itemSeconds, planTree, TEMPLATES, zipName, type NamingOptions } from '../../export/naming';
import { estimateSize, type Bitrate } from '../../export/render';
import { formatBytes } from '../../lib/format';
import { formatClock } from '../../lib/time';
import { useEditor } from '../../state/editor';
import { heads } from '../../state/tracks';
import { useExport } from '../../state/exporter';
import { jamuraiFileName, toJamurai } from '../../persist/sessionDoc';
import { currentDoc } from '../../state/persistence';
import { useSession } from '../../state/session';

const BITRATES: Bitrate[] = [128, 192, 320];

export function ExportPanel() {
  const { t, i18n } = useTranslation();
  const file = useSession((s) => s.file);
  const analysis = useSession((s) => s.analysis);
  const tracks = useEditor((s) => s.tracks);
  const ex = useExport();
  const info = analysis.status === 'done' ? analysis.result.info : null;

  const date = ex.date ?? info?.recordedOn ?? isoDate(file?.lastModified ?? 0);
  const naming: NamingOptions = {
    template: ex.template,
    date,
    extension: ex.format,
    favoritesOnly: ex.favoritesOnly,
    folderPerTag: ex.folderPerTag,
    words: {
      favorite: t('export.favoriteWord'),
      track: t('export.trackWord'),
      noTag: t('export.noTagFolder'),
    },
  };
  const plan = buildPlan(tracks, naming);
  const name = zipName(date);
  const seconds = plan.reduce((s, p) => s + itemSeconds(p), 0);
  const hasFavorites = heads(tracks).some((tr) => tr.favorite);
  const normalize = ex.normalize[ex.format];
  const tree = planTree(plan, name);

  if (!file || !info) return null;
  const wavShape = {
    sampleRate: info.sampleRate,
    channels: info.channels,
    bitDepth: info.encoding === 'float' ? 32 : (info.bitDepth ?? 16),
  };
  const size = plan.reduce(
    (s, p) => s + estimateSize(itemSeconds(p), { format: ex.format, bitrate: ex.bitrate, normalize }, wavShape),
    0,
  );
  const running = ex.run.status === 'running';

  const save = async (target: SaveTarget) => {
    const destination = await pickDestination(target, name);
    if (destination) ex.start(file, plan, destination, target, target === 'zip' ? name : name.replace(/\.zip$/, ''));
  };

  const sampleTitle = plan[0]?.path.split('/').at(-1) ?? '';
  const templateLabel = (id: (typeof TEMPLATES)[number]) =>
    buildPlan(tracks, { ...naming, template: id, folderPerTag: false })[0]?.path ?? t(`export.template.${id}`);

  return (
    <section className="export" aria-labelledby="export-title">
      <div className="section-head">
        <Typography.Title level={3} id="export-title">
          {t('export.title')}
        </Typography.Title>
        <Typography.Text type="secondary">
          {t('export.summary', {
            count: plan.length,
            duration: formatClock(seconds),
            size: formatBytes(size, i18n.language),
          })}
        </Typography.Text>
      </div>

      <div className="export-grid">
        <div className="export-field">
          <span className="export-label" id="export-format">
            {t('export.format')}
          </span>
          <Segmented
            aria-labelledby="export-format"
            value={ex.format}
            disabled={running}
            onChange={(v) => ex.set({ format: v as 'wav' | 'mp3' })}
            options={[
              { value: 'wav', label: t('export.wav') },
              { value: 'mp3', label: 'MP3' },
            ]}
          />
          {ex.format === 'mp3' ? (
            <Segmented
              aria-label={t('export.bitrate')}
              value={ex.bitrate}
              disabled={running}
              onChange={(v) => ex.set({ bitrate: v as Bitrate })}
              options={BITRATES.map((b) => ({ value: b, label: `${b} kbps` }))}
            />
          ) : (
            <Typography.Text type="secondary" className="export-help">
              {t('export.wavHelp', {
                bits: info.encoding === 'float' ? t('export.float') : `${wavShape.bitDepth} bit`,
                rate: (info.sampleRate / 1000).toLocaleString(i18n.language),
              })}
            </Typography.Text>
          )}
        </div>

        <div className="export-field">
          <span className="export-inline">
            <Checkbox checked={normalize} disabled={running} onChange={(e) => ex.setNormalize(e.target.checked)}>
              {t('export.normalize')}
            </Checkbox>
            <Tooltip
              trigger={['hover', 'focus']}
              title={
                <ul className="tooltip-list">
                  {(
                    t('export.normalizeHelp', {
                      returnObjects: true,
                    }) as string[]
                  ).map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              }
            >
              <InfoCircleOutlined className="export-info" aria-label={t('export.normalizeWhat')} tabIndex={0} />
            </Tooltip>
          </span>
          <Checkbox
            checked={ex.favoritesOnly && hasFavorites}
            disabled={running || !hasFavorites}
            onChange={(e) => ex.set({ favoritesOnly: e.target.checked })}
          >
            {t('export.favoritesOnly')}
          </Checkbox>
          <Checkbox
            checked={ex.folderPerTag}
            disabled={running}
            onChange={(e) => ex.set({ folderPerTag: e.target.checked })}
          >
            {t('export.folderPerTag')}
          </Checkbox>
        </div>

        <div className="export-field">
          <label className="export-label" htmlFor="export-date">
            {t('export.date')}
          </label>
          <DatePicker
            id="export-date"
            allowClear={false}
            disabled={running}
            value={dayjs(date)}
            format="YYYY-MM-DD"
            onChange={(d) => ex.setDate(d ? d.format('YYYY-MM-DD') : null)}
          />
          <label className="export-label" htmlFor="export-template">
            {t('export.names')}
          </label>
          <Select
            id="export-template"
            value={ex.template}
            disabled={running}
            onChange={(v) => ex.set({ template: v })}
            popupMatchSelectWidth={false}
            options={TEMPLATES.map((id) => ({
              value: id,
              label: templateLabel(id),
            }))}
          />
        </div>
      </div>

      <Collapse
        className="export-preview"
        items={[
          {
            key: 'tree',
            label: t('export.preview', {
              name: ex.folderPerTag || plan.length !== 1 ? name : sampleTitle,
            }),
            children: plan.length ? (
              <Tree showLine showIcon={false} selectable={false} defaultExpandAll treeData={tree} />
            ) : (
              <Typography.Text type="secondary">{t('export.nothing')}</Typography.Text>
            ),
          },
        ]}
      />

      <ExportStatus />

      {!running && (
        <div className="export-actions">
          <Button type="primary" size="large" disabled={!plan.length} onClick={() => void save('zip')}>
            {t('export.saveZip')}
          </Button>
          <Tooltip trigger={['hover', 'focus']} title={t('sessions.downloadHelp')}>
            <Button size="large" type="text" onClick={downloadProject}>
              {t('sessions.download')}
            </Button>
          </Tooltip>
          {canSaveToFolder() && (
            <Button
              size="large"
              icon={<FolderOpenOutlined />}
              disabled={!plan.length}
              onClick={() => void save('folder')}
            >
              {t('export.saveFolder')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function downloadProject() {
  const doc = currentDoc();
  if (!doc) return;
  const url = URL.createObjectURL(new Blob([toJamurai(doc)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = jamuraiFileName(doc);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function ExportStatus() {
  const { t } = useTranslation();
  const run = useExport((s) => s.run);
  const cancel = useExport((s) => s.cancel);
  const dismiss = useExport((s) => s.dismiss);

  if (run.status === 'running') {
    return (
      <div className="export-running" aria-live="polite" aria-busy="true">
        <Typography.Text strong>{t('export.running', { path: run.path })}</Typography.Text>
        <Progress percent={Math.floor(run.ratio * 100)} status="active" aria-label={t('export.runningLabel')} />
        <div className="section-head">
          <Typography.Text type="secondary">
            {run.remainingSec !== null ? t('analysis.remaining', { time: formatClock(run.remainingSec) }) : ' '}
          </Typography.Text>
          <Button danger onClick={cancel}>
            {t('export.cancel')}
          </Button>
        </div>
      </div>
    );
  }
  if (run.status === 'done') {
    return (
      <Alert
        role="status"
        type="success"
        showIcon
        closable={{ onClose: dismiss }}
        title={t(run.target === 'zip' ? 'export.doneZip' : 'export.doneFolder', { count: run.count, name: run.name })}
        description={run.target === 'zip' ? t('export.doneZipHelp') : undefined}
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

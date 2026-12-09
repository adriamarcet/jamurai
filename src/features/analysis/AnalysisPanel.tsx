import { Alert, Button, Collapse, Progress, Table, Typography } from 'antd';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { detectTracks } from '../../audio/silence';
import type { DetectedTrack } from '../../audio/types';
import { formatClock } from '../../lib/time';
import { useSession } from '../../state/session';

function TrackTable({ tracks, numbered }: { tracks: DetectedTrack[]; numbered: boolean }) {
  const { t } = useTranslation();
  return (
    <Table<DetectedTrack & { n: number }>
      size="small"
      pagination={false}
      rowKey="start"
      dataSource={tracks.map((tr, i) => ({ ...tr, n: i + 1 }))}
      columns={[
        ...(numbered
          ? [{ title: t('tracks.number'), dataIndex: 'n', render: (n: number) => String(n).padStart(2, '0') }]
          : []),
        { title: t('tracks.start'), dataIndex: 'start', render: (s: number) => formatClock(s) },
        { title: t('tracks.end'), dataIndex: 'end', render: (s: number) => formatClock(s) },
        {
          title: t('tracks.duration'),
          key: 'duration',
          render: (_: unknown, r: DetectedTrack) => formatClock(r.end - r.start),
        },
      ]}
    />
  );
}

function Result() {
  const { t } = useTranslation();
  const analysis = useSession((s) => s.analysis);
  const settings = useSession((s) => s.settings);
  const envelope = analysis.status === 'done' ? analysis.result.envelope : null;
  const tracks = useMemo(() => (envelope ? detectTracks(envelope, settings) : []), [envelope, settings]);
  if (analysis.status !== 'done') return null;

  const kept = tracks.filter((tr) => !tr.short);
  const short = tracks.filter((tr) => tr.short);

  return (
    <section className="analysis-result" aria-labelledby="result-title">
      <Alert
        role="status"
        type={kept.length ? 'success' : 'warning'}
        showIcon
        title={
          <span id="result-title">
            {kept.length ? t('analysis.done', { count: kept.length }) : t('analysis.noTracks')}
          </span>
        }
        description={
          kept.length
            ? t('analysis.doneHelp', { duration: formatClock(analysis.result.info.durationSec) })
            : t('analysis.noTracksHelp')
        }
      />
      {kept.length > 0 && <TrackTable tracks={kept} numbered />}
      {short.length > 0 && (
        <Collapse
          ghost
          items={[
            {
              key: 'short',
              label: t('analysis.hiddenShort', { count: short.length, seconds: settings.minTrackSec }),
              children: <TrackTable tracks={short} numbered={false} />,
            },
          ]}
        />
      )}
    </section>
  );
}

export function AnalysisPanel() {
  const { t } = useTranslation();
  const analysis = useSession((s) => s.analysis);
  const analyze = useSession((s) => s.analyze);
  const cancel = useSession((s) => s.cancelAnalysis);

  if (analysis.status === 'running') {
    const pct = Math.floor(analysis.ratio * 100);
    return (
      <section className="analysis-running" aria-live="polite" aria-busy="true">
        <Typography.Text strong>{t('analysis.running')}</Typography.Text>
        <Progress percent={pct} status="active" aria-label={t('analysis.running')} />
        <Typography.Text type="secondary">
          {analysis.remainingSec === null
            ? t('analysis.estimating')
            : t('analysis.remaining', { time: formatClock(Math.ceil(analysis.remainingSec)) })}
        </Typography.Text>
        <Button onClick={cancel}>{t('analysis.cancel')}</Button>
      </section>
    );
  }

  return (
    <>
      <div className="analysis-actions" aria-live="polite">
        <Button type="primary" size="large" onClick={analyze}>
          {analysis.status === 'done' ? t('analysis.again') : t('analysis.start')}
        </Button>
        {analysis.status === 'cancelled' && <Typography.Text type="secondary">{t('analysis.cancelled')}</Typography.Text>}
      </div>
      {analysis.status === 'error' && (
        <Alert
          role="alert"
          type="error"
          showIcon
          title={t(`errors.${analysis.code}.title`)}
          description={t(`errors.${analysis.code}.help`)}
        />
      )}
      <Result />
    </>
  );
}

import { Alert, Button, Progress, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { formatClock } from '../../lib/time';
import { useEditor } from '../../state/editor';
import { useSession } from '../../state/session';
import { visible } from '../../state/tracks';
import { Editor } from '../editor/Editor';
import { ExportPanel } from '../export/ExportPanel';

function Result() {
  const { t } = useTranslation();
  const analysis = useSession((s) => s.analysis);
  const count = useEditor((s) => visible(s.tracks).length);
  const ready = useEditor((s) => s.durationSec > 0);
  if (analysis.status !== 'done' || !ready) return null;

  return (
    <>
      <Alert
        role="status"
        type={count ? 'success' : 'warning'}
        showIcon
        title={count ? t('analysis.done', { count }) : t('analysis.noTracks')}
        description={
          count
            ? t('analysis.doneHelp', { duration: formatClock(analysis.result.info.durationSec) })
            : t('analysis.noTracksHelp')
        }
      />
      <Editor />
      {count > 0 && <ExportPanel />}
    </>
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
        {analysis.status === 'cancelled' && (
          <Typography.Text type="secondary">{t('analysis.cancelled')}</Typography.Text>
        )}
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

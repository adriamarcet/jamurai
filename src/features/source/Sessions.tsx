import { DeleteOutlined } from '@ant-design/icons';
import { Alert, Button, Popconfirm, Typography, Upload } from 'antd';
import { useTranslation } from 'react-i18next';
import { stripExtension } from '../../lib/fileName';
import { formatBytes } from '../../lib/format';
import { formatClock } from '../../lib/time';
import {
  continueFound,
  dismissFound,
  forget,
  importJamurai,
  stopWaiting,
  usePersistence,
  waitForAudio,
} from '../../state/persistence';

function savedOn(ms: number, lang: string) {
  return new Intl.DateTimeFormat(lang, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(ms);
}

/** Empty state: rehearsals worked on before, and opening a .jamurai. */
export function RecentSessions() {
  const { t, i18n } = useTranslation();
  const recent = usePersistence((s) => s.recent);
  const waitingFor = usePersistence((s) => s.waitingFor);
  const available = usePersistence((s) => s.available);

  return (
    <section className="recent" aria-labelledby="recent-title">
      <div className="section-head">
        <Typography.Title level={3} id="recent-title">
          {t('sessions.recent')}
        </Typography.Title>
        <Upload
          accept=".jamurai,application/json"
          showUploadList={false}
          beforeUpload={(f) => {
            void importJamurai(f);
            return false;
          }}
        >
          <Button>{t('sessions.import')}</Button>
        </Upload>
      </div>
      {!available && <Typography.Text type="secondary">{t('sessions.unavailable')}</Typography.Text>}
      {available && !recent.length && <Typography.Text type="secondary">{t('sessions.none')}</Typography.Text>}
      {recent.length > 0 && (
        <ul className="recent-list">
          {recent.map((r) => (
            <li
              key={r.id}
              className={waitingFor?.audio.fingerprint === r.id ? 'recent-item is-waiting' : 'recent-item'}
            >
              <div className="recent-text">
                <Typography.Text strong>{stripExtension(r.name)}</Typography.Text>
                <Typography.Text type="secondary">
                  {t('sessions.meta', {
                    count: r.trackCount,
                    duration: formatClock(r.durationSec),
                    saved: savedOn(r.savedAt, i18n.language),
                  })}
                </Typography.Text>
              </div>
              <Button onClick={() => void waitForAudio(r.id)}>{t('sessions.continue')}</Button>
              <Popconfirm
                title={t('sessions.forgetConfirm', {
                  name: stripExtension(r.name),
                })}
                okText={t('sessions.forget')}
                cancelText={t('common.cancel')}
                onConfirm={() => void forget(r.id)}
              >
                <Button
                  type="text"
                  icon={<DeleteOutlined />}
                  aria-label={t('sessions.forgetLabel', {
                    name: stripExtension(r.name),
                  })}
                />
              </Popconfirm>
            </li>
          ))}
        </ul>
      )}
      <Typography.Text type="secondary" className="recent-note">
        {t('sessions.note')}
      </Typography.Text>
    </section>
  );
}

/** Above the drop zone: what audio is needed, or why the chosen one was refused. */
export function SessionNotice() {
  const { t, i18n } = useTranslation();
  const waitingFor = usePersistence((s) => s.waitingFor);
  const error = usePersistence((s) => s.error);

  if (waitingFor) {
    const name = stripExtension(waitingFor.audio.name);
    return (
      <Alert
        role={error ? 'alert' : 'status'}
        type={error === 'mismatch' ? 'error' : 'info'}
        showIcon
        title={error === 'mismatch' ? t('sessions.mismatch', { name }) : t('sessions.waiting', { name })}
        description={t('sessions.waitingHelp', {
          file: waitingFor.audio.name,
          size: formatBytes(waitingFor.audio.size, i18n.language),
        })}
        action={
          <Button size="small" onClick={stopWaiting}>
            {t('common.cancel')}
          </Button>
        }
      />
    );
  }
  if (error && error !== 'mismatch') {
    return <Alert role="alert" type="error" showIcon closable title={t(`sessions.error.${error}`)} />;
  }
  return null;
}

/** The chosen audio has saved work: continue it or start again. */
export function ResumePrompt() {
  const { t, i18n } = useTranslation();
  const found = usePersistence((s) => s.found);
  if (!found) return null;
  const count = found.tracks.filter((tr) => !tr.removed).length;
  return (
    <Alert
      className="resume"
      type="info"
      showIcon
      title={t('sessions.found', {
        saved: savedOn(found.savedAt, i18n.language),
      })}
      description={t('sessions.foundHelp', { count })}
      action={
        <div className="resume-actions">
          <Button type="primary" onClick={() => void continueFound()}>
            {t('sessions.continueHere')}
          </Button>
          <Button onClick={dismissFound}>{t('sessions.startOver')}</Button>
        </div>
      }
    />
  );
}

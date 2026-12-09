import { Alert, Button } from 'antd';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Registers the service worker. When a new version is waiting, a quiet notice
 * offers to update; the work is already saved, so reloading loses nothing.
 */
export function UpdateNotice() {
  const { t } = useTranslation();
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Look for a new version every hour while the app stays open.
      if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });
  if (!needRefresh) return null;
  return (
    <Alert
      className="update-notice"
      role="status"
      type="info"
      title={t('app.update')}
      action={
        <Button size="small" type="primary" onClick={() => void updateServiceWorker(true)}>
          {t('app.updateNow')}
        </Button>
      }
      closable={{ onClose: () => setNeedRefresh(false) }}
    />
  );
}

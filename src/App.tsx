import { Layout, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { AppHeader } from './app/AppHeader';
import { ISSUES_URL, KOFI_URL } from './app/links';

export function App() {
  const { t } = useTranslation();
  return (
    <Layout className="app">
      <AppHeader />
      <Layout.Content className="app-main">
        <section className="empty-state" aria-labelledby="empty-title">
          <Typography.Title level={2} id="empty-title">
            {t('empty.title')}
          </Typography.Title>
          <Typography.Paragraph type="secondary">{t('empty.hint')}</Typography.Paragraph>
        </section>
      </Layout.Content>
      <Layout.Footer className="app-footer">
        <Typography.Text type="secondary">{t('app.privacy')}</Typography.Text>
        <Typography.Link href={KOFI_URL} target="_blank" rel="noopener noreferrer">
          {t('app.kofi')}
        </Typography.Link>
        <Typography.Link href={ISSUES_URL} target="_blank" rel="noopener noreferrer">
          {t('app.contact')}
        </Typography.Link>
      </Layout.Footer>
    </Layout>
  );
}

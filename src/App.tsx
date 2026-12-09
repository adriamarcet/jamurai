import { Layout, Typography } from 'antd';
import { useTranslation } from 'react-i18next';
import { AppHeader } from './app/AppHeader';
import { ISSUES_URL, KOFI_URL } from './app/links';
import { AnalysisPanel } from './features/analysis/AnalysisPanel';
import { CutSettingsPanel } from './features/analysis/CutSettingsPanel';
import { useEditorSync } from './features/editor/useEditorSync';
import { SourcePicker } from './features/source/SourcePicker';
import { useSession } from './state/session';

export function App() {
  const { t } = useTranslation();
  const hasFile = useSession((s) => s.file !== null);
  useEditorSync();
  return (
    <Layout className="app">
      <AppHeader />
      <Layout.Content className="app-main">
        <SourcePicker />
        {hasFile && (
          <div className="workbench">
            <CutSettingsPanel />
            <AnalysisPanel />
          </div>
        )}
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

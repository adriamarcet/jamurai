import { DesktopOutlined, DownloadOutlined, MoonOutlined, SunOutlined } from '@ant-design/icons';
import { Button, Segmented, Select, Tooltip, Typography } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, toLanguage, type Language } from '../i18n';
import { usePreferences, type ThemePreference } from '../state/preferences';
import { KOFI_URL } from './links';
import { useInstall } from './useInstall';

const THEME_ICONS: Record<ThemePreference, ReactNode> = {
  system: <DesktopOutlined />,
  light: <SunOutlined />,
  dark: <MoonOutlined />,
};

const LANGUAGE_NAMES: Record<Language, string> = { es: 'Español', en: 'English' };

export function AppHeader() {
  const { t, i18n } = useTranslation();
  const theme = usePreferences((s) => s.theme);
  const setTheme = usePreferences((s) => s.setTheme);
  const install = useInstall();

  return (
    <header className="app-header">
      <div className="brand">
        <span className="brand-logo">Jamurai</span>
        {/* The slogan is intentionally not translated. */}
        <span className="brand-slogan">Cut long audio files into tracks</span>
      </div>
      <div className="header-tools">
        <Select
          aria-label={t('app.language')}
          value={toLanguage(i18n.resolvedLanguage)}
          onChange={(lng: Language) => void i18n.changeLanguage(lng)}
          options={SUPPORTED_LANGUAGES.map((l) => ({ value: l, label: LANGUAGE_NAMES[l] }))}
          variant="borderless"
          popupMatchSelectWidth={false}
        />
        <Segmented<ThemePreference>
          className="theme-switch"
          size="small"
          aria-label={t('app.theme.label')}
          value={theme}
          onChange={setTheme}
          options={(['system', 'light', 'dark'] as const).map((v) => ({
            value: v,
            label: (
              <Tooltip title={t(`app.theme.${v}`)}>
                <span className="theme-option">
                  {THEME_ICONS[v]}
                  <span className="visually-hidden">{t(`app.theme.${v}`)}</span>
                </span>
              </Tooltip>
            ),
          }))}
        />
        {install && (
          <Button type="text" icon={<DownloadOutlined />} onClick={() => void install()}>
            {t('app.install')}
          </Button>
        )}
        <Typography.Link className="header-kofi" href={KOFI_URL} target="_blank" rel="noopener noreferrer">
          {t('app.kofi')}
        </Typography.Link>
      </div>
    </header>
  );
}

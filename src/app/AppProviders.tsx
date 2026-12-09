import { App as AntApp, ConfigProvider } from 'antd';
import enUS from 'antd/locale/en_US';
import esES from 'antd/locale/es_ES';
import dayjs from 'dayjs';
import 'dayjs/locale/es';
import { useEffect, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toLanguage } from '../i18n';
import { usePreferences } from '../state/preferences';
import { buildTheme, type ColorScheme } from './theme';
import { useSystemDark } from './useSystemDark';

export function useColorScheme(): ColorScheme {
  const pref = usePreferences((s) => s.theme);
  const systemDark = useSystemDark();
  if (pref === 'system') return systemDark ? 'dark' : 'light';
  return pref;
}

export function AppProviders({ children }: { children: ReactNode }) {
  const { i18n, t } = useTranslation();
  const lang = toLanguage(i18n.resolvedLanguage);
  const scheme = useColorScheme();
  const theme = useMemo(() => buildTheme(scheme), [scheme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dataset.theme = scheme;
    document.documentElement.style.colorScheme = scheme;
    document.title = t('app.documentTitle');
    dayjs.locale(lang);
  }, [lang, scheme, t]);

  return (
    <ConfigProvider theme={theme} locale={lang === 'es' ? esES : enUS}>
      {/* The `jamurai` class exposes antd's CSS variables (--ant-color-*) to our own components. */}
      <AntApp className="jamurai">{children}</AntApp>
    </ConfigProvider>
  );
}

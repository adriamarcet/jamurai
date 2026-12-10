import { theme as antdTheme, type ThemeConfig } from 'antd';

/**
 * Jamurai palette ("tape editing"). Custom canvas components read these
 * through `useJamuraiColors` so the waveform follows the active theme.
 */
export const palette = {
  light: {
    bg: '#F4F5F2', // Leader
    surface: '#FFFFFF',
    text: '#1F2126', // Graphite
    /** Secondary text: ≥ 4.5:1 on bg, surface and the drop zone (WCAG AA). */
    textSecondary: '#55585F',
    placeholder: '#5F6268',
    wave: '#2B4FC4', // Splice blue
    waveDim: '#C3CBE3',
    primary: '#2B4FC4', // Splice blue
    cut: '#F0B429', // Grease pencil
    cue: '#D43D2A', // Cue red
    /** Segments of a join, in order: ≥ 3:1 on the surface. */
    segments: ['#2B4FC4', '#0F7B6C', '#7A3FB8', '#A5561A'],
    /** Songs, by creation order: ≥ 3:1 on the surface and the page (WCAG AA for graphics). */
    songs: ['#C2410C', '#15803D', '#7E22CE', '#BE185D', '#0E7490', '#4D7C0F', '#92400E', '#4338CA'],
  },
  dark: {
    bg: '#1F2126',
    surface: '#282B31',
    text: '#ECEDEA',
    textSecondary: '#AEB1B8',
    placeholder: '#9A9DA4',
    wave: '#7D98F2',
    waveDim: '#3E4763',
    primary: '#7D98F2',
    cut: '#F0B429',
    cue: '#F0604D',
    segments: ['#7D98F2', '#4FC1B0', '#C29BF0', '#E39A5B'],
    songs: ['#FB923C', '#4ADE80', '#C084FC', '#F472B6', '#22D3EE', '#A3E635', '#D6A274', '#A5B4FC'],
  },
} as const;

export type ColorScheme = keyof typeof palette;

const FONT = "'Archivo Variable', system-ui, -apple-system, 'Segoe UI', sans-serif";

export function buildTheme(scheme: ColorScheme): ThemeConfig {
  const p = palette[scheme];
  return {
    algorithm: scheme === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    cssVar: { key: 'jamurai' },
    token: {
      colorPrimary: p.primary,
      colorLink: p.primary,
      colorInfo: p.primary,
      // Text on solid primary buttons: dark on the light blue of the dark theme (AA).
      colorTextLightSolid: scheme === 'dark' ? p.bg : '#FFFFFF',
      colorError: p.cue,
      colorWarning: p.cut,
      colorBgLayout: p.bg,
      colorBgContainer: p.surface,
      colorText: p.text,
      colorTextSecondary: p.textSecondary,
      colorTextDescription: p.textSecondary,
      colorTextPlaceholder: p.placeholder,
      colorErrorText: p.cue,
      colorErrorTextHover: p.cue,
      fontFamily: FONT,
      fontSize: 15,
      borderRadius: 6,
      borderRadiusSM: 4,
      borderRadiusLG: 6,
      boxShadow: 'none',
      boxShadowSecondary: 'none',
      motionDurationMid: '0.15s',
    },
    components: {
      Layout: { headerBg: p.bg, bodyBg: p.bg, footerBg: p.bg, headerPadding: '0 24px' },
      // Tooltips are inverted: Graphite with white text in light, Leader with
      // Graphite text in dark. The global colorTextLightSolid is dark in the
      // dark theme (for primary buttons), so it must not reach tooltips.
      Tooltip: {
        colorBgSpotlight: scheme === 'dark' ? palette.light.bg : palette.light.text,
        colorTextLightSolid: scheme === 'dark' ? palette.dark.bg : '#FFFFFF',
      },
    },
  };
}

import en from './locales/en.json';
import es from './locales/es.json';
import { pickLanguage } from './index';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? keys(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe('pickLanguage', () => {
  it('uses Spanish for any Spanish locale', () => {
    expect(pickLanguage(['es-ES'])).toBe('es');
    expect(pickLanguage(['es-419', 'en'])).toBe('es');
  });

  it('falls back to English for other languages', () => {
    expect(pickLanguage(['ca-ES'])).toBe('en');
    expect(pickLanguage(['fr', 'de'])).toBe('en');
    expect(pickLanguage([])).toBe('en');
  });

  it('takes the first supported language in order', () => {
    expect(pickLanguage(['fr', 'es', 'en'])).toBe('es');
  });
});

describe('translations', () => {
  it('have the same keys in Spanish and English', () => {
    expect(keys(es).sort()).toEqual(keys(en).sort());
  });
});

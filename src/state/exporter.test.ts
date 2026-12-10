import { migrateExportPrefs } from './exporter';

describe('saved save options', () => {
  it('turn the old templates into name options', () => {
    expect(migrateExportPrefs({ format: 'wav', template: 'date-number-title' }, 0)).toEqual({
      format: 'wav',
      numbering: 'rehearsal',
      prefix: null,
    });
    expect(migrateExportPrefs({ template: 'number-title' }, 0)).toEqual({ numbering: 'rehearsal', prefix: '' });
    expect(migrateExportPrefs({ template: 'title' }, 0)).toEqual({ numbering: 'none', prefix: '' });
  });

  it('leave current options alone', () => {
    expect(migrateExportPrefs({ numbering: 'song' }, 1)).toEqual({ numbering: 'song' });
  });
});

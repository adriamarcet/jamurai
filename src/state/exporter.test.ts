import { EXPORT_VERSION, migrateExportPrefs } from './exporter';

const tagDefaults = { folderPerTag: true, addTag: false };

describe('saved save options', () => {
  it('turn the old templates into name options', () => {
    expect(migrateExportPrefs({ format: 'wav', template: 'date-number-title' }, 0)).toEqual({
      format: 'wav',
      numbering: 'rehearsal',
      prefix: null,
      ...tagDefaults,
    });
    expect(migrateExportPrefs({ template: 'number-title' }, 0)).toEqual({
      numbering: 'rehearsal',
      prefix: '',
      ...tagDefaults,
    });
    expect(migrateExportPrefs({ template: 'title' }, 0)).toEqual({ numbering: 'none', prefix: '', ...tagDefaults });
  });

  it('turn songs into tags once: a folder per tag on, the tag out of the name', () => {
    expect(migrateExportPrefs({ folderPerTag: false, addSong: true, numbering: 'song', prefix: '' }, 1)).toEqual({
      folderPerTag: true,
      addTag: false,
      numbering: 'tag',
      prefix: '',
    });
    expect(migrateExportPrefs({ numbering: 'rehearsal' }, 1)).toEqual({ numbering: 'rehearsal', ...tagDefaults });
  });

  it('leave current options alone', () => {
    const now = { numbering: 'tag', folderPerTag: false, addTag: true };
    expect(migrateExportPrefs(now, EXPORT_VERSION)).toEqual(now);
  });
});

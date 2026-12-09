import { stripExtension } from './fileName';

describe('stripExtension', () => {
  it('keeps every dot but the last one (bug: name cut at the first dot)', () => {
    expect(stripExtension('ensayo.12.dic.mp3')).toBe('ensayo.12.dic');
  });

  it('handles plain names', () => {
    expect(stripExtension('ensayo.wav')).toBe('ensayo');
    expect(stripExtension('ensayo')).toBe('ensayo');
  });

  it('leaves dotfiles alone', () => {
    expect(stripExtension('.wav')).toBe('.wav');
  });
});

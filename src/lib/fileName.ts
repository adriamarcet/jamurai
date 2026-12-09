/**
 * Remove only the final extension: `ensayo.12.dic.mp3` → `ensayo.12.dic`.
 * Names without an extension, or dotfiles like `.wav`, are returned as is.
 */
export function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return name;
  return name.slice(0, dot);
}

export const ACCEPTED_AUDIO = '.wav,.wave,.bwf,.rf64,.mp3,.m4a,.mp4,.aac,audio/*';

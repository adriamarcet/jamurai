/**
 * What a saved file says about itself (title, artist, album…), so that
 * players, phones, cars and CD burners show the rehearsal like an album.
 */
export interface TrackTags {
  title: string;
  /** Artist or band; also written as the album artist. */
  artist: string;
  album: string;
  genre: string;
  /** Rehearsal date, `YYYY-MM-DD`. */
  date: string | null;
  /** Track number as in the file name (the real one when saving only favorites). */
  track: number;
  /** Rows in the rehearsal, or in the tag when numbering within each tag. */
  total: number;
  /** The track's tag (song), as the grouping. */
  grouping: string;
}

/** Album data from the save bar; null means no tags are written. */
export interface AlbumInfo {
  artist: string;
  album: string;
  genre: string;
  date: string | null;
}

export const SOFTWARE = 'Jamurai';

/** Genre suggestions; any text is allowed. */
export const GENRES = [
  'Rock',
  'Pop',
  'Jazz',
  'Blues',
  'Folk',
  'Metal',
  'Punk',
  'Funk',
  'Soul',
  'Reggae',
  'Hip-Hop',
  'Electronic',
  'Classical',
  'Flamenco',
  'Latin',
  'Country',
];

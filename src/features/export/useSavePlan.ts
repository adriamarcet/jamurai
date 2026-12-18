import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { canSaveToFolder, pickDestination, type SaveTarget } from '../../export/exportClient';
import { buildPlan, isoDate, itemSeconds, zipName, type NamingOptions } from '../../export/naming';
import { estimateSize } from '../../export/render';
import { jamuraiFileName, toJamurai } from '../../persist/sessionDoc';
import { useEditor } from '../../state/editor';
import { useExport } from '../../state/exporter';
import { currentDoc } from '../../state/persistence';
import { useSession } from '../../state/session';
import { heads } from '../../state/tracks';

type T = TFunction;

/** Rehearsal date and name options as the bar has them now. */
function namingNow(t: T): { date: string; album: string; naming: NamingOptions } {
  const { file, analysis } = useSession.getState();
  const ex = useExport.getState();
  const info = analysis.status === 'done' ? analysis.result.info : null;
  const date = ex.date ?? info?.recordedOn ?? isoDate(file?.lastModified ?? 0);
  const album = ex.album ?? t('album.default', { date });
  return {
    date,
    album,
    naming: {
      numbering: ex.numbering,
      prefix: ex.prefix ?? date,
      addTag: ex.addTag,
      favoriteText: ex.favoriteText ?? t('export.favoriteWord'),
      rootFolder: ex.rootFolder,
      extension: ex.format,
      favoritesOnly: ex.favoritesOnly,
      folderPerTag: ex.folderPerTag,
      words: { track: t('export.trackWord') },
      album: ex.writeTags ? { artist: ex.artist, album, genre: ex.genre, date } : null,
    },
  };
}

/** "Save" on a row: that track (or join) alone, named as in the ZIP but without folders. */
export async function saveTrack(trackId: string, t: T) {
  const { file } = useSession.getState();
  const ex = useExport.getState();
  if (!file || ex.run.status === 'running') return;
  const { naming } = namingNow(t);
  const item = buildPlan(useEditor.getState().tracks, {
    ...naming,
    favoritesOnly: false,
    folderPerTag: false,
    rootFolder: '',
  }).find((p) => p.trackId === trackId);
  if (!item) return;
  const destination = await pickDestination('file', item.path);
  if (destination) ex.start(file, [item], destination, 'file', item.path);
}

/** What would be saved with the options of the bar, and how to save it. */
export function useSavePlan() {
  const { t } = useTranslation();
  const file = useSession((s) => s.file);
  const analysis = useSession((s) => s.analysis);
  const tracks = useEditor((s) => s.tracks);
  const ex = useExport();
  const info = analysis.status === 'done' ? analysis.result.info : null;
  const { date, album, naming } = namingNow(t);
  const plan = buildPlan(tracks, naming);
  const name = zipName(date);
  const seconds = plan.reduce((s, p) => s + itemSeconds(p), 0);
  const hasFavorites = heads(tracks).some((tr) => tr.favorite);
  const normalize = ex.normalize[ex.format];
  const wavShape = info && {
    sampleRate: info.sampleRate,
    channels: info.channels,
    bitDepth: info.encoding === 'float' ? 32 : (info.bitDepth ?? 16),
  };
  const size = wavShape
    ? plan.reduce(
        (s, p) => s + estimateSize(itemSeconds(p), { format: ex.format, bitrate: ex.bitrate, normalize }, wavShape),
        0,
      )
    : 0;

  const save = async (target: SaveTarget) => {
    if (!file) return;
    const destination = await pickDestination(target, name);
    if (destination) ex.start(file, plan, destination, target, target === 'zip' ? name : name.replace(/\.zip$/, ''));
  };

  return {
    file,
    info,
    ex,
    date,
    album,
    plan,
    name,
    seconds,
    size,
    hasFavorites,
    normalize,
    wavShape,
    running: ex.run.status === 'running',
    canFolder: canSaveToFolder(),
    save,
  };
}

export function downloadProject() {
  const doc = currentDoc();
  if (!doc) return;
  const url = URL.createObjectURL(new Blob([toJamurai(doc)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = jamuraiFileName(doc);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

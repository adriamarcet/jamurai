import type { PlanItem } from './naming';
import type { RenderOptions } from './render';

/** Where the files go. */
export type Destination =
  | { kind: 'file'; handle: FileSystemFileHandle }
  | { kind: 'dir'; handle: FileSystemDirectoryHandle }
  | { kind: 'opfs'; name: string }
  | { kind: 'memory' };

export type ExportRequest =
  | {
      type: 'start';
      file: File;
      items: PlanItem[];
      options: RenderOptions;
      destination: Destination;
      /** One track written as a plain file, not inside a ZIP. */
      single: boolean;
      lastModified: number;
    }
  | { type: 'cancel' };

export type ExportResponse =
  | { type: 'progress'; doneSec: number; totalSec: number; path: string }
  | { type: 'done'; blob?: Blob }
  | { type: 'cancelled' }
  | { type: 'error'; message: string };

export const OPFS_PREFIX = 'jamurai-export-';

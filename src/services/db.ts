import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  CustomEqPreset,
  DjPresetBundle,
  DjProject,
  ExportRecord,
  Playlist,
  SfxAsset,
  TrackMetadata,
} from '../types/audio';

interface MohitDjDbSchema extends DBSchema {
  tracks: {
    key: string;
    value: TrackMetadata;
    indexes: { 'by-createdAt': number };
  };
  trackBlobs: {
    key: string;
    value: { id: string; blob: Blob };
  };
  playlists: {
    key: string;
    value: Playlist;
  };
  projects: {
    key: string;
    value: DjProject;
    indexes: { 'by-updatedAt': number };
  };
  eqPresets: {
    key: string;
    value: CustomEqPreset;
  };
  djPresets: {
    key: string;
    value: DjPresetBundle;
  };
  exports: {
    key: string;
    value: ExportRecord;
    indexes: { 'by-createdAt': number };
  };
  exportBlobs: {
    key: string;
    value: { id: string; blob: Blob };
  };
  customSfx: {
    key: string;
    value: SfxAsset;
  };
  customSfxBlobs: {
    key: string;
    value: { id: string; blob: Blob };
  };
}

const DB_NAME = 'mohit-dj-studio-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<MohitDjDbSchema>> | null = null;

export function getDb() {
  if (!dbPromise) {
    dbPromise = openDB<MohitDjDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('tracks')) {
          const trackStore = db.createObjectStore('tracks', { keyPath: 'id' });
          trackStore.createIndex('by-createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('trackBlobs')) {
          db.createObjectStore('trackBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('playlists')) {
          db.createObjectStore('playlists', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('projects')) {
          const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
          projectStore.createIndex('by-updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('eqPresets')) {
          db.createObjectStore('eqPresets', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('djPresets')) {
          db.createObjectStore('djPresets', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('exports')) {
          const exportStore = db.createObjectStore('exports', { keyPath: 'id' });
          exportStore.createIndex('by-createdAt', 'createdAt');
        }
        if (!db.objectStoreNames.contains('exportBlobs')) {
          db.createObjectStore('exportBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('customSfx')) {
          db.createObjectStore('customSfx', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('customSfxBlobs')) {
          db.createObjectStore('customSfxBlobs', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

// Tracks
export async function saveTrack(meta: TrackMetadata, blob: Blob): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['tracks', 'trackBlobs'], 'readwrite');
  await tx.objectStore('tracks').put(meta);
  await tx.objectStore('trackBlobs').put({ id: meta.id, blob });
  await tx.done;
}

export async function getAllTracks(): Promise<TrackMetadata[]> {
  const db = await getDb();
  const items = await db.getAll('tracks');
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getTrackBlob(id: string): Promise<Blob | undefined> {
  const db = await getDb();
  const record = await db.get('trackBlobs', id);
  return record?.blob;
}

export async function deleteTrack(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['tracks', 'trackBlobs'], 'readwrite');
  await tx.objectStore('tracks').delete(id);
  await tx.objectStore('trackBlobs').delete(id);
  await tx.done;
}

export async function updateTrackMetadata(meta: TrackMetadata): Promise<void> {
  const db = await getDb();
  await db.put('tracks', meta);
}

// Playlists
export async function getAllPlaylists(): Promise<Playlist[]> {
  const db = await getDb();
  const lists = await db.getAll('playlists');
  return lists.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function savePlaylist(playlist: Playlist): Promise<void> {
  const db = await getDb();
  await db.put('playlists', playlist);
}

export async function deletePlaylist(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('playlists', id);
}

// Projects
export async function getAllProjects(): Promise<DjProject[]> {
  const db = await getDb();
  const projects = await db.getAll('projects');
  return projects.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function saveProject(project: DjProject): Promise<void> {
  const db = await getDb();
  await db.put('projects', { ...project, updatedAt: Date.now() });
}

export async function deleteProject(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('projects', id);
}

// Custom EQ Presets
export async function getAllCustomEqPresets(): Promise<CustomEqPreset[]> {
  const db = await getDb();
  return db.getAll('eqPresets');
}

export async function saveCustomEqPreset(preset: CustomEqPreset): Promise<void> {
  const db = await getDb();
  await db.put('eqPresets', preset);
}

export async function deleteCustomEqPreset(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('eqPresets', id);
}

// Custom / Favourited DJ Preset Bundles
export async function getAllSavedDjPresets(): Promise<DjPresetBundle[]> {
  const db = await getDb();
  return db.getAll('djPresets');
}

export async function saveDjPresetBundle(bundle: DjPresetBundle): Promise<void> {
  const db = await getDb();
  await db.put('djPresets', bundle);
}

export async function deleteDjPresetBundle(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('djPresets', id);
}

// Export History
export async function saveExportRecord(record: ExportRecord, blob: Blob): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['exports', 'exportBlobs'], 'readwrite');
  await tx.objectStore('exports').put(record);
  await tx.objectStore('exportBlobs').put({ id: record.id, blob });
  await tx.done;
}

export async function getAllExports(): Promise<ExportRecord[]> {
  const db = await getDb();
  const list = await db.getAll('exports');
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

export async function getExportBlob(id: string): Promise<Blob | undefined> {
  const db = await getDb();
  const entry = await db.get('exportBlobs', id);
  return entry?.blob;
}

export async function deleteExportRecord(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['exports', 'exportBlobs'], 'readwrite');
  await tx.objectStore('exports').delete(id);
  await tx.objectStore('exportBlobs').delete(id);
  await tx.done;
}

// Custom SFX
export async function saveCustomSfx(asset: SfxAsset, blob: Blob): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['customSfx', 'customSfxBlobs'], 'readwrite');
  await tx.objectStore('customSfx').put(asset);
  await tx.objectStore('customSfxBlobs').put({ id: asset.id, blob });
  await tx.done;
}

export async function getAllCustomSfx(): Promise<SfxAsset[]> {
  const db = await getDb();
  return db.getAll('customSfx');
}

export async function getCustomSfxBlob(id: string): Promise<Blob | undefined> {
  const db = await getDb();
  const entry = await db.get('customSfxBlobs', id);
  return entry?.blob;
}

export async function deleteCustomSfx(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['customSfx', 'customSfxBlobs'], 'readwrite');
  await tx.objectStore('customSfx').delete(id);
  await tx.objectStore('customSfxBlobs').delete(id);
  await tx.done;
}

import type { BoardDocument } from '../types/whiteboard';
import { DEFAULT_SETTINGS, type AppSettings } from '../types/settings';
import { createId } from '../utils/id';

const DB_NAME = 'ustoz_bilmasin_db';
const DB_VERSION = 1;
const BOARDS_STORE = 'boards';
const LS_BOARDS_KEY = 'ustoz_bilmasin_boards_v1';
const LS_SETTINGS_KEY = 'ustoz_bilmasin_settings_v1';
const LS_ACTIVE_BOARD_KEY = 'ustoz_bilmasin_active_board_v1';

export function createDefaultBoard(title = 'Linear Algebra Session 1'): BoardDocument {
  const now = Date.now();
  return {
    id: createId('board'),
    title,
    mode: 'smart',
    elements: [],
    viewport: { offsetX: 0, offsetY: 0, scale: 1 },
    createdAt: now,
    updatedAt: now,
  };
}

function openDatabase(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(BOARDS_STORE)) {
          db.createObjectStore(BOARDS_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readLocalStorageBoards(): BoardDocument[] {
  try {
    const raw = localStorage.getItem(LS_BOARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as BoardDocument[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalStorageBoards(boards: BoardDocument[]): void {
  try {
    localStorage.setItem(LS_BOARDS_KEY, JSON.stringify(boards));
  } catch {
    // Ignore quota errors cleanly
  }
}

export async function listBoards(): Promise<BoardDocument[]> {
  const db = await openDatabase();
  if (!db) {
    return readLocalStorageBoards().sort((a, b) => b.updatedAt - a.updatedAt);
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BOARDS_STORE, 'readonly');
      const store = tx.objectStore(BOARDS_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as BoardDocument[]) ?? [];
        if (items.length === 0) {
          const fallback = readLocalStorageBoards();
          resolve(fallback.sort((a, b) => b.updatedAt - a.updatedAt));
        } else {
          resolve(items.sort((a, b) => b.updatedAt - a.updatedAt));
        }
      };
      req.onerror = () => {
        resolve(readLocalStorageBoards().sort((a, b) => b.updatedAt - a.updatedAt));
      };
    } catch {
      resolve(readLocalStorageBoards().sort((a, b) => b.updatedAt - a.updatedAt));
    }
  });
}

export async function saveBoard(board: BoardDocument): Promise<BoardDocument> {
  const updated: BoardDocument = {
    ...board,
    updatedAt: Date.now(),
  };

  // Always keep localStorage mirror for instant sync & fallback
  const existing = readLocalStorageBoards().filter((b) => b.id !== updated.id);
  existing.unshift(updated);
  writeLocalStorageBoards(existing);

  const db = await openDatabase();
  if (!db) return updated;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BOARDS_STORE, 'readwrite');
      const store = tx.objectStore(BOARDS_STORE);
      store.put(updated);
      tx.oncomplete = () => resolve(updated);
      tx.onerror = () => resolve(updated);
    } catch {
      resolve(updated);
    }
  });
}

export async function loadBoard(boardId: string): Promise<BoardDocument | null> {
  const boards = await listBoards();
  return boards.find((b) => b.id === boardId) ?? null;
}

export async function deleteBoard(boardId: string): Promise<void> {
  const existing = readLocalStorageBoards().filter((b) => b.id !== boardId);
  writeLocalStorageBoards(existing);

  const db = await openDatabase();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(BOARDS_STORE, 'readwrite');
      const store = tx.objectStore(BOARDS_STORE);
      store.delete(boardId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function getActiveBoardId(): string | null {
  try {
    return localStorage.getItem(LS_ACTIVE_BOARD_KEY);
  } catch {
    return null;
  }
}

export function setActiveBoardId(id: string): void {
  try {
    localStorage.setItem(LS_ACTIVE_BOARD_KEY, id);
  } catch {
    // ignore
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(LS_SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<AppSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

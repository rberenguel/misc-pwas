// Client-side local MOO2 1.31 asset uploader, ZIP unpacker, and IndexedDB store.

const DB_NAME = 'orion2re-assets-v1';
const STORE_NAME = 'files';

export const REQUIRED_ASSETS = [
  'DIPLOMAT.LBX',
  'PATCH13.LBX',
  'FONTS.LBX',
  'BUFFER0.LBX',
  'GSTAR.LBX',
];

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'path' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listStoredAssets() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

export async function clearStoredAssets() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function putBatch(entries) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const entry of entries) {
      store.put(entry);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function normalizeAssetPath(rawPath) {
  let clean = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
  // Ignore macOS metadata entries inside ZIPs or folders
  if (!clean || clean.endsWith('/') || clean.startsWith('__MACOSX/') || clean.includes('/._')) {
    return null;
  }
  const base = clean.split('/').pop();
  if (!base || base.startsWith('.')) return null;
  return clean;
}

function stripCommonPrefix(entries) {
  if (entries.length === 0) return entries;
  const parts = entries.map((e) => e.path.split('/'));
  if (parts.every((p) => p.length > 1 && p[0] === parts[0][0])) {
    const prefix = parts[0][0] + '/';
    return entries.map((e) => ({ ...e, path: e.path.slice(prefix.length) }));
  }
  return entries;
}

async function inflateRaw(compressed) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser does not support DecompressionStream("deflate-raw") for ZIP unpacking.');
  }
  const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

// Minimal client-side ZIP reader (Store=0, Deflate=8) via Central Directory.
async function unpackZip(arrayBuffer, onProgress) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);

  // Locate End of Central Directory (EOCD) signature 0x06054b50
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('Invalid ZIP archive (missing EOCD signature).');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const decoder = new TextDecoder('utf-8');
  const results = [];

  let offset = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('Corrupt ZIP central directory.');
    }
    const method = view.getUint16(offset + 10, true);
    const compSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const rawName = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    const path = normalizeAssetPath(rawName);
    if (!path) continue;

    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
      throw new Error(`Corrupt ZIP local header for ${rawName}`);
    }
    const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);

    let data;
    if (method === 0) {
      data = slice.slice();
    } else if (method === 8) {
      data = await inflateRaw(slice);
    } else {
      throw new Error(`Unsupported ZIP compression method ${method} for ${rawName}`);
    }

    results.push({ path, data, size: data.byteLength });
    if (onProgress) onProgress((i + 1) / Math.max(1, totalEntries));
  }

  return stripCommonPrefix(results);
}

export async function ingestFiles(fileList, onProgress) {
  const files = Array.from(fileList || []);
  if (files.length === 0) return 0;

  let collected = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (file.name.toLowerCase().endsWith('.zip')) {
      const ab = await file.arrayBuffer();
      const unpacked = await unpackZip(ab, (p) => {
        if (onProgress) onProgress((i + p) / files.length);
      });
      collected.push(...unpacked);
    } else {
      const rawPath = file.webkitRelativePath || file.name;
      const path = normalizeAssetPath(rawPath);
      if (path) {
        const data = new Uint8Array(await file.arrayBuffer());
        collected.push({ path, data, size: data.byteLength });
      }
      if (onProgress) onProgress((i + 1) / files.length);
    }
  }

  collected = stripCommonPrefix(collected);
  if (collected.length > 0) {
    await putBatch(collected);
  }
  return collected.length;
}

export function validateStoredAssets(entries) {
  const lowerNames = new Set(entries.map((e) => e.path.split('/').pop().toLowerCase()));
  const status = REQUIRED_ASSETS.map((name) => ({
    name,
    present: lowerNames.has(name.toLowerCase()),
  }));
  const totalBytes = entries.reduce((sum, e) => sum + (e.size || e.data?.byteLength || 0), 0);
  return {
    ready: status.every((s) => s.present),
    status,
    count: entries.length,
    totalBytes,
  };
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

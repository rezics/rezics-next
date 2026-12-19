import { invoke, isTauri } from '@tauri-apps/api/core';

type Directory = FileSystemDirectoryHandle & {
  queryPermission(options: { mode: 'readwrite' }): Promise<PermissionState>;
};

type Folder = { id: string; name: string; handle?: Directory };
export type Plan = {
  folder: Folder;
  hours: number;
  saved?: number;
  failure?: { at: number; reason: 'permission' | 'archive' | 'write' };
};

export type BackupFolders = {
  choose(): Promise<Folder | undefined>;
  read(): Promise<Plan | undefined>;
  forget?(): Promise<void>;
  save(previous: Plan | undefined, next?: Plan): Promise<void>;
  write(plan: Plan, archive: string, name: string): Promise<void>;
};

function desktop(device: string): BackupFolders {
  // Only Rust can resolve a folder ID. A path returned as a display label is never used for writes.
  return {
    async choose() {
      const id = crypto.randomUUID();
      const name = await invoke<string | null>('vault_pick_backup_folder', { id });
      return name ? { id, name } : undefined;
    },
    async read() {
      const plan = await invoke<string | null>('vault_backup_plan', { device });
      return plan ? JSON.parse(plan) : undefined;
    },
    save(previous, next) {
      return invoke('vault_set_backup_plan', {
        device,
        expected: previous ? JSON.stringify(previous) : null,
        plan: next ? JSON.stringify(next) : null,
        selection: previous?.folder.id === next?.folder.id ? null : (next?.folder.id ?? null),
      });
    },
    write(plan, archive, name) {
      return invoke('vault_write_backup', { device, expected: JSON.stringify(plan), archive, name });
    },
  };
}

// FileSystemDirectoryHandle is structured-cloneable. Keep the grant outside both the vault
// records and portable archive, scoped to this installation even after a restore of the same profile.
async function preferences<T>(mode: IDBTransactionMode, request: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('rezics-vault-backups', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('plans');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => resolve(open.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction('plans', mode, { durability: 'strict' });
      const result = request(transaction.objectStore('plans'));
      transaction.oncomplete = () => resolve(result.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

async function writeBrowser(plan: Plan, archive: string, name: string) {
  const folder = plan.folder.handle;
  // A background alarm must never ask the user for access. Reselecting a folder is an explicit action.
  if (!folder || (await folder.queryPermission({ mode: 'readwrite' })) !== 'granted')
    throw new DOMException('Choose the folder again.', 'NotAllowedError');
  try {
    await folder.getFileHandle(name);
    throw Error('Backup name already exists.');
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error;
  }
  const file = await folder.getFileHandle(name, { create: true });
  let stream: FileSystemWritableFileStream | undefined;
  try {
    stream = await file.createWritable();
    await stream.write(archive);
    await stream.close();
    if ((await (await file.getFile()).text()) !== archive) throw Error('Incomplete backup.');
  } catch (error) {
    await stream?.abort().catch(() => {});
    // Some browsers expose an empty placeholder before the transactional stream closes.
    const empty = await file.getFile().then(
      (f) => f.size === 0,
      () => false,
    );
    if (empty) await folder.removeEntry(name).catch(() => {});
    throw error;
  }
}

export async function backupFolders(device: string): Promise<BackupFolders | undefined> {
  if (isTauri()) return (await invoke<boolean>('vault_supports_backup_folders')) ? desktop(device) : undefined;
  const host = window as Window & { showDirectoryPicker?: (options: { mode: 'readwrite' }) => Promise<Directory> };
  if (
    !host.showDirectoryPicker ||
    !window.indexedDB ||
    !navigator.locks ||
    typeof FileSystemDirectoryHandle === 'undefined' ||
    !('queryPermission' in FileSystemDirectoryHandle.prototype) ||
    typeof FileSystemFileHandle === 'undefined' ||
    !('createWritable' in FileSystemFileHandle.prototype)
  )
    return;
  const forget = async () => {
    await preferences('readwrite', (store) => store.delete(device));
  };
  return {
    async choose() {
      const handle = await host.showDirectoryPicker!({ mode: 'readwrite' });
      return { id: crypto.randomUUID(), name: handle.name, handle };
    },
    read: () => preferences('readonly', (store) => store.get(device)),
    forget,
    async save(_, next) {
      if (next) await preferences('readwrite', (store) => store.put(next, device));
      else await forget();
    },
    write: writeBrowser,
  };
}

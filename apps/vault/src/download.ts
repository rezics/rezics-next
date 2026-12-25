import { invoke, isTauri, Resource } from '@tauri-apps/api/core';
import { streamDigest } from '@rezics/vault/archive';

type Archive = AsyncIterable<string>;
type Target = [device: string, expectedPlan: string, name: string];
export function backupName() {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return 'rezics-vault-' + stamp + '-' + crypto.randomUUID() + '.json';
}

// Group small JSON lines so each one does not incur an IPC or filesystem
// round trip. Pass large attachment records through without copying them.
async function* buffered(archive: Archive) {
  const limit = 128 * 1024;
  let pending = '';
  for await (const chunk of archive) {
    if (pending && pending.length + chunk.length > limit) {
      yield pending;
      pending = '';
    }
    if (chunk.length >= limit) yield chunk;
    else pending += chunk;
  }
  if (pending) yield pending;
}

export async function writeNativeBackup(archive: Archive, target?: Target) {
  // Rust stages only encrypted data. The webview cannot supply a path for publication.
  const file = new Resource(await invoke<number>('vault_begin_backup'));
  try {
    for await (const chunk of buffered(archive)) await invoke('vault_write_backup', { rid: file.rid, chunk });
  } catch (error) {
    await file.close().catch(() => {});
    throw error;
  }
  // Finish consumes the handle, even on cancellation or publication failure.
  await invoke('vault_finish_backup', { rid: file.rid, target: target ?? null });
}

async function* encoded(archive: Archive) {
  const encoder = new TextEncoder();
  for await (const text of buffered(archive)) yield encoder.encode(text);
}

async function* readback(file: File) {
  const reader = file.stream().getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

async function writeCheckedFile(file: FileSystemFileHandle, chunks: AsyncIterable<Uint8Array<ArrayBuffer>>) {
  const stream = await file.createWritable();
  async function* write() {
    for await (const bytes of chunks) {
      await stream.write(bytes);
      yield bytes;
    }
  }
  try {
    const expected = await streamDigest(write());
    await stream.close();
    const saved = await file.getFile();
    return (await streamDigest(readback(saved))) === expected ? saved : undefined;
  } catch (error) {
    await stream.abort().catch(() => {});
    throw error;
  }
}

export async function writeBrowserBackup(file: FileSystemFileHandle, archive: Archive) {
  if (!(await writeCheckedFile(file, encoded(archive)))) throw Error('Incomplete backup.');
}

type SaveWindow = Window & {
  showSaveFilePicker?(options: { suggestedName: string }): Promise<FileSystemFileHandle>;
};

async function destination(suggestedName: string) {
  try {
    return await (window as SaveWindow).showSaveFilePicker!({ suggestedName });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return;
    throw error;
  }
}

export async function downloadBackup(archive: Archive) {
  if (isTauri()) {
    await writeNativeBackup(archive);
    return 'Check the destination you chose for the saved file. If you canceled, export again.';
  }
  const archiveName = backupName();
  if ((window as SaveWindow).showSaveFilePicker) {
    const file = await destination(archiveName);
    if (!file) return;
    await writeBrowserBackup(file, archive);
    return 'Vault wrote the file and checked the saved bytes. Keep a copy outside this device.';
  }
  await downloadStream(archiveName, encoded(archive));
  return 'Check Downloads for the saved file. Keep a copy outside this device.';
}

function safeName(name: string) {
  return name.replace(/[\x00-\x1f/\\:*?"<>|\u202a-\u202e\u2066-\u2069]/g, '_').replace(/^\.+/, '_') || 'attachment';
}

export async function saveAttachmentCopy(name: string, chunks: AsyncIterable<Uint8Array<ArrayBuffer>>) {
  if ((window as SaveWindow).showSaveFilePicker) {
    const file = await destination(safeName(name));
    if (!file) return 'Save canceled.';
    try {
      const saved = await writeCheckedFile(file, chunks);
      if (saved) return 'Saved and verified “\u2068' + saved.name + '\u2069”.';
    } catch {
      // The provider may have created the destination before a read or write failed.
    }
    throw Error('Couldn’t verify the saved copy. Check the destination for a partial file and try a new location.');
  }
  return downloadStream(name, chunks);
}

export async function downloadStream(name: string, chunks: AsyncIterable<Uint8Array<ArrayBuffer>>) {
  const file = safeName(name);
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { open } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: file });
    if (!path) return 'Save canceled.';
    const output = await open(path, { create: true, write: true, read: false, truncate: true });
    try {
      for await (const bytes of chunks) {
        let offset = 0;
        while (offset < bytes.length) {
          const written = await output.write(bytes.subarray(offset));
          if (!written) throw Error('Could not finish writing the file.');
          offset += written;
        }
      }
    } finally {
      await output.close();
    }
    return 'Saved the decrypted copy.';
  }
  // Let the browser spool the download without collecting the chunks on the JS heap.
  const source = chunks[Symbol.asyncIterator]();
  const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
    async pull(controller) {
      const { done, value } = await source.next();
      if (done) controller.close();
      else controller.enqueue(value);
    },
    async cancel() {
      await source.return?.();
    },
  });
  const blob = await new Response(stream, { headers: { 'Content-Type': 'application/octet-stream' } }).blob();
  const link = document.createElement('a');
  link.download = file;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return 'Check Downloads for the saved copy.';
}

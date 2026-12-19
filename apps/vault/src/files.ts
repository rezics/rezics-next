import { isTauri } from '@tauri-apps/api/core';
import type { Content } from '@rezics/vault';

export async function readAttachment(file: File): Promise<Content['file']> {
  const reader = new FileReader();
  const data = await new Promise<string>((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read the attachment.'));
    reader.readAsDataURL(file);
  });
  return { name: file.name, type: file.type, data };
}

export async function download(name: string, data: string | Uint8Array<ArrayBuffer>) {
  const file =
    name.replace(/[\x00-\x1f/\\:*?"<>|\u202a-\u202e\u2066-\u2069]/g, '_').replace(/^\.+/, '_') || 'attachment';
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeTextFile, writeFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({
      defaultPath: file,
      // Android's document picker uses this extension to select the backup MIME type.
      filters:
        typeof data === 'string' && file.endsWith('.json') ? [{ name: 'Encrypted backup', extensions: ['json'] }] : [],
    });
    if (!path) return;
    if (typeof data === 'string') await writeTextFile(path, data);
    else await writeFile(path, data);
    return;
  }
  const link = document.createElement('a');
  link.download = file;
  link.href = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

export function downloadAttachment(file: NonNullable<Content['file']>) {
  return download(
    file.name,
    Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0)),
  );
}

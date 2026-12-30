import { link, open, unlink } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  DriveError,
  downloadStream,
  exchange,
  publicExchange,
  uploadFile,
  type DriveCall,
  type DriveVersion,
} from '@rezics/client/drive';
import { driveSchemas, isDriveRead, type DriveOperation } from '@rezics/operations/drive';
import { client, UsageError } from './media-client.ts';

const help = `Use bun examples/assets/drive.ts with one of these commands
  call OPERATION [JSON] [IDEMPOTENCY_KEY]
  upload PATH [PARENT_ID|-] [IDEMPOTENCY_KEY]
  replace PATH FILE_ID [IDEMPOTENCY_KEY]
  resume PATH UPLOAD_ID
  download FILE_ID DESTINATION
  shared LINK_ID DESTINATION
  public LINK_ID DESTINATION`;

async function save(call: Parameters<typeof downloadStream>[0], version: DriveVersion, to: string, shareId?: string) {
  const path = to + '.' + crypto.randomUUID() + '.partial';
  const file = await open(path, 'wx', 0o600);
  try {
    try {
      const reader = downloadStream(call, version, shareId).getReader();
      for (;;) {
        const part = await reader.read();
        if (part.done) break;
        await file.writeFile(part.value);
      }
      await file.sync();
    } finally {
      await file.close();
    }
    // A verified file is visible atomically. Never replace an existing destination.
    await link(path, to);
    return version;
  } finally {
    await unlink(path);
  }
}

async function run([verb, arg, value, key]: string[]) {
  if (!arg || !verb) throw new UsageError(help);
  const guest = verb === 'public';
  const kernel = client(!guest);
  const call: DriveCall = (op, input, key) => exchange(kernel, op, input, key);
  if (guest) {
    if (!value) throw new UsageError(help);
    const source = await publicExchange(kernel, 'resolve', { id: arg });
    if (!source.version) throw new UsageError('This release has no downloadable version.');
    return save((op, input) => publicExchange(kernel, op, input), source.version, value, arg);
  }
  if (verb === 'call') {
    if (!Object.hasOwn(driveSchemas().requests, arg)) throw new UsageError(help);
    const op = arg as DriveOperation;
    if (!isDriveRead(op) && !key) throw new UsageError('Supply a stable idempotency key for this change.');
    return call(op, JSON.parse(value ?? '{}'), key);
  }
  if (verb === 'upload' || verb === 'resume' || verb === 'replace') {
    if (verb !== 'upload' && !value) throw new UsageError(help);
    const resume = verb === 'resume' ? await call('status', { id: value! }) : undefined;
    const node = verb === 'replace' ? await call('get', { id: value! }) : undefined;
    if (node && (!node.version || node.trashedAt)) throw new UsageError('Select a current file.');
    const parentId = resume ? resume.parentId : node ? node.parentId : value && value !== '-' ? value : null;
    return uploadFile(call, Bun.file(arg), {
      name: resume?.name ?? node?.name ?? basename(arg).normalize('NFC'),
      parentId,
      ...(resume ? { resume } : {}),
      ...(node ? { replace: { id: node.id, revision: node.revision } } : {}),
      ...(key ? { key } : {}),
      onProgress(bytes, upload) {
        if (bytes === 0 || bytes === upload.bytes || bytes % 67108864 === 0)
          console.error(JSON.stringify({ upload: upload.id, bytes, total: upload.bytes }));
      },
    });
  }
  if (value && (verb === 'shared' || verb === 'download')) {
    const source = verb === 'download' ? await call('get', { id: arg }) : await call('resolve', { id: arg });
    if (!source.version) throw new UsageError('This item has no downloadable version.');
    return save(call, source.version, value, verb === 'download' ? undefined : arg);
  }
  throw new UsageError(help);
}
try {
  console.log(JSON.stringify(await run(Bun.argv.slice(2)), null, 2));
} catch (error) {
  console.error(
    error instanceof UsageError || error instanceof DriveError
      ? error.message
      : 'Drive operation failed. Check the arguments, file access and destination.',
  );
  process.exitCode = 1;
}

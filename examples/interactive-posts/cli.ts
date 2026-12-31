import { link, lstat, opendir, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import {
  createInteractiveClient,
  downloadInteractiveSource,
  InteractivePostError,
  InteractiveReadbackError,
  interactiveOperations,
  publishInteractive,
  saveInteractiveDraft,
  uploadInteractive,
  type InteractiveCall,
  type InteractiveOperation,
} from '@rezics/client/interactive-post';
import { fromPlainText, serializeDocument } from '@rezics/document';
import {
  buildInteractiveWeb,
  InteractiveWebError,
  MAX_INTERACTIVE_EXPANDED_BYTES,
  MAX_INTERACTIVE_FILES,
  MAX_INTERACTIVE_SOURCE_BYTES,
  type InteractiveWebFile,
} from '@rezics/interactive-web';
import { client, UsageError } from '../assets/media-client.ts';
import { localBytes } from '../local-file.ts';

const help = `Use bun examples/interactive-posts/cli.ts with one command
  prepare PATH
  upload PATH TARGET_JSON BEGIN_KEY
  resume PATH TARGET_JSON BEGIN_KEY PACKAGE_ID
  draft TEXT_FILE SUBMISSION_JSON DRAFT_KEY
  submit TEXT_FILE SUBMISSION_JSON SUBMIT_KEY
  source author PACKAGE_ID DESTINATION.zip
  source reviewer APPROVAL_ID DESTINATION.zip
  publish APPROVAL_ID POST_KEY
  call OPERATION JSON [IDEMPOTENCY_KEY]

PATH accepts a dedicated folder, ZIP or self-contained HTML file.
SUBMISSION_JSON carries packageVersionId, target, licence and optional metadata.
Operations: ${Object.keys(interactiveOperations).join(', ')}`;

async function readFolder(root: string) {
  const files: InteractiveWebFile[] = [];
  let remaining = MAX_INTERACTIVE_EXPANDED_BYTES;
  let entries = 0;
  async function visit(parent: string, depth: number) {
    for await (const entry of await opendir(join(root, parent))) {
      if (++entries > MAX_INTERACTIVE_FILES * 16 || depth > 16 || files.length >= MAX_INTERACTIVE_FILES)
        throw new UsageError('Choose a project with at most 128 files and 16 path components.');
      if (entry.name.startsWith('.') || (!entry.isFile() && !entry.isDirectory()))
        throw new UsageError('Choose a dedicated project folder without hidden files, links or special files.');
      const path = parent ? parent + '/' + entry.name : entry.name;
      if (entry.isDirectory()) await visit(path, depth + 1);
      else {
        const local = join(root, path);
        const info = await lstat(local);
        const bytes = info.isFile() && info.size === 0 ? new Uint8Array() : await localBytes(local, remaining);
        remaining -= bytes.byteLength;
        files.push({ path, bytes });
      }
    }
  }
  await visit('', 1);
  return files;
}

async function prepare(path: string) {
  if ((await lstat(path)).isDirectory()) return buildInteractiveWeb({ files: await readFolder(path) });
  if (/\.zip$/i.test(path)) return buildInteractiveWeb({ zip: await localBytes(path, MAX_INTERACTIVE_SOURCE_BYTES) });
  if (!/\.html?$/i.test(path)) throw new UsageError(help);
  const bytes = await localBytes(path, MAX_INTERACTIVE_EXPANDED_BYTES);
  return buildInteractiveWeb({ files: [{ path: 'index.html', bytes }] });
}

async function saveSource(call: InteractiveCall, role: string, id: string, destination: string) {
  if (!/\.zip$/i.test(destination) || (role !== 'reviewer' && role !== 'author')) throw new UsageError(help);
  const record =
    role === 'reviewer'
      ? await call('inspect', { role, approvalId: id })
      : await call('status', { packageVersionId: id });
  if (('approvalId' in record ? record.approvalId : record.packageVersionId) !== id)
    throw new UsageError('The source identity changed. Inspect the selection again.');
  const locator =
    role === 'reviewer'
      ? { purpose: 'review' as const, approvalId: id }
      : { purpose: 'author' as const, packageVersionId: id };
  const bytes = await downloadInteractiveSource(call, locator, record.source);
  const temporary = destination + '.' + crypto.randomUUID() + '.partial';
  const file = await open(temporary, 'wx', 0o600);
  try {
    try {
      await file.writeFile(bytes);
      await file.sync();
    } finally {
      await file.close();
    }
    await link(temporary, destination);
    return { packageVersionId: record.packageVersionId, source: record.source, output: record.output };
  } finally {
    await unlink(temporary);
  }
}

async function run(args: string[]) {
  const [command, first, second, third, fourth] = args;
  if (!first) throw new UsageError(help);
  if (command === 'prepare' && args.length === 2) return (await prepare(first)).manifest;
  const kernel = client(true);
  const call = createInteractiveClient(kernel);
  if (command === 'publish' && second && args.length === 3) return publishInteractive(kernel, first, { key: second });
  if (command === 'call' && second && args.length <= 4 && Object.hasOwn(interactiveOperations, first)) {
    const op = first as InteractiveOperation;
    if ((interactiveOperations[op] === 'write') !== !!third) throw new UsageError(help);
    return call(op, JSON.parse(second), third ? { idempotencyKey: third } : {});
  }
  if (!second || !third) throw new UsageError(help);
  if (command === 'source' && args.length === 4) return saveSource(call, first, second, third);
  if ((command === 'submit' || command === 'draft') && args.length === 4) {
    const metadata = JSON.parse(second);
    if (!metadata || typeof metadata !== 'object' || 'body' in metadata) throw new UsageError(help);
    const limit = 2 * 1024 * 1024;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await localBytes(first, limit));
    if (!/[\p{L}\p{N}]/u.test(text))
      throw new UsageError('Write a readable plain-text version of the interactive Post.');
    // Reject oversized paragraph lists before allocating a document node for every line.
    const tooLarge = new UsageError('The Post body including paragraph IDs must fit in 2 MiB.');
    const maxLines = Math.floor(limit / '{"type":"paragraph","attrs":{"id":"paragraph-1"}}'.length);
    if (text.split(/\r\n?|\n/, maxLines + 1).length > maxLines) throw tooLarge;
    // Keep the same document IDs when resending the same file and key after an uncertain result.
    let paragraph = 0;
    const body = fromPlainText(text, 'text', () => 'paragraph-' + ++paragraph);
    if (Buffer.byteLength(serializeDocument(body)) > limit) throw tooLarge;
    if (command === 'draft') return saveInteractiveDraft(kernel, { ...metadata, body }, { key: third });
    return call('submit', { ...metadata, body }, { idempotencyKey: third });
  }
  if ((command === 'upload' && args.length === 4) || (command === 'resume' && args.length === 5 && fourth)) {
    return uploadInteractive(call, await prepare(first), {
      target: JSON.parse(second),
      key: third,
      resume: fourth,
      onProgress(bytes, { packageVersionId, source, state }) {
        console.error(JSON.stringify({ packageVersionId, state, bytes, total: source.byteCount }));
      },
    });
  }
  throw new UsageError(help);
}

try {
  const args = Bun.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') console.log(help);
  else console.log(JSON.stringify(await run(args), null, 2));
} catch (error) {
  if (error instanceof InteractiveReadbackError) {
    console.error(JSON.stringify({ error: error.message, acknowledged: error.receipt }));
  } else if (error instanceof InteractivePostError) {
    const problem = error.failure?.kind === 'problem' && error.failure.problem;
    console.error(
      JSON.stringify({
        error: error.code,
        status: error.status,
        retryAfter: error.failure?.retryAfter,
        ...(problem && { effect: problem.effect_status, requestId: problem.request_id, errors: problem.errors }),
      }),
    );
  } else if (error instanceof InteractiveWebError) {
    console.error(JSON.stringify({ error: error.code, message: error.message }));
  } else if (error instanceof UsageError) console.error(error.message);
  else console.error('Check the command, JSON, file access and connection. Inspect the current state before retrying.');
  process.exitCode = 1;
}

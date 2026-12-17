import { constants } from 'node:fs';
import { open, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { basename } from 'node:path';
import {
  createKernelClient,
  type AssetWorkspacePage,
  type AssetWorkspaceCommand,
  type AssetWorkspaceFilter,
} from '@rezics/client';
import { downloadShopFile, uploadShopFile } from './shop-transfer.ts';
import { intakePath } from '../../packages/distribution/src/intake.ts';

const usage = 'See examples/assets/WORKSPACE.md for usage.';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const key = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const digest = /^[a-f0-9]{64}$/;
const string = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;
function required(value: string | undefined, test?: RegExp) {
  if (!value?.trim() || (test && !test.test(value))) throw new Error(usage);
  return value;
}
function positive(text: string | undefined) {
  const value = Number(required(text, /^[1-9][0-9]{0,9}$/));
  if (value > 2147483646) throw new Error(usage);
  return value;
}
function client() {
  const origin = process.env.REZICS_WORKSPACE_ORIGIN,
    token = process.env.REZICS_WORKSPACE_TOKEN;
  if (!origin || !URL.canParse(origin) || !token || /\s/.test(token))
    throw new Error('Supply a trusted workspace origin and account token.');
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new Error('Use a bare HTTPS or local loopback origin.');
  return createKernelClient(origin, {
    headers: { authorization: 'Bearer ' + token },
    fetch: ((input, init) => {
      const target = new URL(input instanceof Request ? input.url : String(input));
      if (target.origin !== origin || !/^\/v1\/assetWorkspace(?:\/|$)/.test(target.pathname))
        throw new Error('Unexpected destination.');
      return fetch(input, {
        ...init,
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(20000),
      });
    }) as typeof fetch,
  }).assetWorkspace;
}
function result<T>(reply: { status: number; data: T }): NonNullable<T> {
  if (reply.status !== 200 || !reply.data)
    throw new Error(
      'Workspace request failed (HTTP ' +
        reply.status +
        '). Read the current revision and retry uncertain writes with identical inputs.',
    );
  return reply.data;
}
async function read(path: string, limit: number) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > limit) throw new Error(usage);
    return JSON.parse(await file.readFile('utf8'));
  } finally {
    await file.close();
  }
}
async function main() {
  const [action, ...args] = process.argv.slice(2);
  const { values: v, tokens } = parseArgs({
    args,
    tokens: true,
    options: {
      owner: string,
      entry: string,
      key: string,
      revision: string,
      member: string,
      project: string,
      projects: string,
      tags: string,
      notes: string,
      expires: string,
      order: string,
      accept: flag,
      title: string,
      version: string,
      kind: string,
      subject: string,
      target: string,
      seats: string,
      terms: string,
      internal: flag,
      intake: string,
      catalogue: string,
      query: string,
      tag: string,
      after: string,
      sha256: string,
      input: string,
      output: string,
      resume: flag,
    },
  });
  function only(...names: string[]) {
    if (tokens.length !== Object.keys(v).length || Object.keys(v).some((n) => n !== 'owner' && !names.includes(n)))
      throw new Error(usage);
  }
  const ownerId = required(v.owner, uuid);
  const entryId = () => required(v.entry, key);
  const existing = () => ({ ownerId, entryId: entryId(), revision: positive(v.revision) });
  const memberId = () => required(v.member, uuid);
  const list = (input?: string) =>
    input
      ? input
          .split(',')
          .map((part) => part.trim())
          .filter(Boolean)
      : [];
  const usageFields = () => ({ tags: list(v.tags), projects: list(v.projects), notes: v.notes ?? '' });
  const change = ['entry', 'revision'];
  const usageOptions = ['tags', 'projects', 'notes'];
  if (action === 'prepare') {
    only(
      'entry',
      'title',
      'kind',
      'version',
      'terms',
      'seats',
      'intake',
      'catalogue',
      'internal',
      'subject',
      'target',
      'output',
      ...usageOptions,
    );
    const intake = v.intake ? await read(v.intake, 8 * 1024 ** 2) : undefined;
    const report = v.catalogue ? await read(v.catalogue, 1024 ** 2) : intake;
    const files: { name: string; size: number; sha256: string }[] = [];
    if (intake) {
      if (!Array.isArray(intake.files) || intake.files.length > 16) throw new Error('Select up to 16 files.');
      for (const file of intake.files) {
        const name = basename(intakePath(file.path));
        if (
          !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,126}[a-zA-Z0-9]$/.test(name) ||
          !Number.isSafeInteger(file.size) ||
          file.size < 1 ||
          file.size > 67108864 ||
          !digest.test(file.sha256)
        )
          throw new Error('Review file names and pins.');
        if (files.some((f) => f.sha256 === file.sha256)) continue;
        if (files.some((f) => f.name.toLowerCase() === name.toLowerCase()))
          throw new Error('Choose distinct file names.');
        files.push({ name, size: file.size, sha256: file.sha256 });
      }
    }
    const catalogue = report
      ? JSON.stringify({
          release: report.release,
          records: report.records.map(({ id, item }: { id: string; item: unknown }) => ({ id, item })),
        })
      : undefined;
    if (catalogue && Buffer.byteLength(catalogue) > 262144)
      throw new Error('Reduce the selection to fit the private Catalogue.');
    const input: AssetWorkspaceCommand = {
      op: 'add',
      ownerId,
      entryId: v.entry ? entryId() : crypto.randomUUID(),
      seatLimit: positive(v.seats ?? '1'),
      item: {
        title: required(v.title),
        kind: required(v.kind),
        version: required(v.version),
        terms: required(v.terms),
        source: v.internal ? 'internal' : 'reference',
        files,
        ...usageFields(),
        ...(v.subject ? { subjectId: required(v.subject, uuid) } : {}),
        ...(v.target ? { targetId: required(v.target, uuid) } : {}),
      },
      ...(catalogue ? { catalogue } : {}),
    };
    await writeFile(required(v.output), JSON.stringify(input, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    return { entryId: input.entryId, files: files.length, records: report?.records.length ?? 0, output: v.output };
  }
  const service = client();
  if (action === 'list') {
    only('entry', 'after', 'subject', 'project', 'tag', 'sha256', 'query');
    const query: AssetWorkspaceFilter = {
      ownerId,
      ...(v.entry ? { entryId: entryId() } : {}),
      ...(v.after ? { after: required(v.after, key) } : {}),
      ...(v.subject ? { subjectId: required(v.subject, uuid) } : {}),
      ...(v.project ? { project: v.project } : {}),
      ...(v.tag ? { tag: v.tag } : {}),
      ...(v.sha256 ? { sha256: required(v.sha256, digest) } : {}),
      ...(v.query ? { query: v.query } : {}),
    };
    return result(await service.get({ query }));
  }
  if (action === 'download' || action === 'upload') {
    only(...change, 'sha256', ...(action === 'upload' ? ['input', 'accept'] : ['project', 'resume', 'output']));
    const ids = existing(),
      sha256 = required(v.sha256, digest);
    const page: AssetWorkspacePage = result(await service.get({ query: { ownerId, entryId: ids.entryId } }));
    const row = page.items.find((i) => i.entryId === ids.entryId && i.revision === ids.revision);
    const file = row?.item.files.find((f) => f.sha256 === sha256);
    if (!file || row?.item.source !== 'internal') throw new Error('Review a current internal file and its revision.');
    if (action === 'upload') {
      if (!v.accept) throw new Error('Confirm permission to share this file with --accept.');
      await uploadShopFile(
        file,
        required(v.input),
        row.copies.find((f) => f.sha256 === sha256)?.received ?? 0,
        async (offset, data) => {
          result(await service.upload.post({ ...ids, sha256, offset, data }));
        },
      );
    } else
      await downloadShopFile(file, required(v.output), !!v.resume, async (offset) =>
        result(await service.file.post({ ...ids, sha256, offset, ...(v.project ? { project: v.project } : {}) })),
      );
    return { action, ...ids, sha256, size: file.size };
  }
  const apply = ['key', 'accept'];
  if (!v.accept) throw new Error('Review the exact change before using --accept.');
  let body: AssetWorkspaceCommand;
  switch (action) {
    case 'add':
      only(...apply, 'input');
      body = await read(required(v.input), 600000);
      if (body.op !== 'add' || body.ownerId !== ownerId) throw new Error('Unexpected private workspace target.');
      break;
    case 'link':
      only(...apply, 'entry', 'order', ...usageOptions);
      body = { op: 'link', ownerId, entryId: entryId(), orderId: required(v.order, uuid), ...usageFields() };
      break;
    case 'edit':
      only(...apply, ...change, ...usageOptions);
      body = { op: 'edit', ...existing(), ...usageFields() };
      break;
    case 'assign':
      only(...apply, ...change, 'member', 'project', 'expires');
      body = {
        op: 'assign',
        ...existing(),
        project: required(v.project),
        memberId: memberId(),
        expiresAt: v.expires ?? null,
      };
      break;
    case 'revoke':
      only(...apply, ...change, 'member');
      body = { op: 'revoke', ...existing(), memberId: memberId() };
      break;
    case 'allow-curator':
    case 'remove-curator':
      only(...apply, 'member');
      body = { op: 'curator', ownerId, memberId: memberId(), allow: action === 'allow-curator' };
      break;
    case 'remove':
      only(...apply, ...change);
      body = { op: 'remove', ...existing() };
      break;
    case 'reset':
      only(...apply, ...change, 'sha256');
      body = { op: 'reset', ...existing(), sha256: required(v.sha256, digest) };
      break;
    default:
      throw new Error(usage);
  }
  return result(await service.post(body, { headers: { 'idempotency-key': JSON.stringify(required(v.key, key)) } }));
}
try {
  console.log(JSON.stringify(await main(), null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Workspace operation failed.');
  process.exitCode = 1;
}

import { readPageAuthors } from '../identity/read';
import type { AccountIdentity as AccountChoice } from '../accounts/reference';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { locales } from '../paraglide/runtime.js';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import type { SessionEnv } from '../session/client';
import { kernelClient } from '../kernel/client';
import type { AssetWorkspaceCommand, AssetWorkspacePage, AssetWorkspaceReceipt, ShopChunk } from '@rezics/client';

const uuid = v.pipe(v.string(), v.uuid());
const positive = v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(2147483646));
const text = (n: number) => v.pipe(v.string(), v.minLength(1), v.maxLength(n));
const sha256 = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const terms = {
  tags: v.pipe(v.array(text(64)), v.maxLength(32)),
  projects: v.pipe(v.array(text(96)), v.maxLength(32)),
  notes: v.pipe(v.string(), v.maxLength(1024)),
};
const fixed = { ownerId: uuid, entryId: uuid, revision: positive };
const transfer = { ...fixed, sha256, offset: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(67108863)) };
const command = v.variant('op', [
  v.strictObject({ op: v.literal('link'), ownerId: uuid, entryId: uuid, orderId: uuid, ...terms }),
  v.strictObject({
    op: v.literal('add'),
    ownerId: uuid,
    entryId: uuid,
    seatLimit: positive,
    item: v.strictObject({
      ...terms,
      title: text(144),
      version: text(144),
      kind: text(48),
      subjectId: v.optional(uuid),
      terms: text(2048),
      source: v.picklist(['internal', 'reference']),
      files: v.pipe(v.array(v.strictObject({ name: text(128), size: positive, sha256 })), v.maxLength(1)),
    }),
  }),
  v.strictObject({ op: v.literal('edit'), ...fixed, ...terms }),
  v.strictObject({ op: v.literal('remove'), ...fixed }),
  v.strictObject({
    op: v.literal('assign'),
    ...fixed,
    memberId: uuid,
    project: text(96),
    expiresAt: v.nullable(text(40)),
  }),
  v.strictObject({ op: v.literal('revoke'), ...fixed, memberId: uuid }),
  v.strictObject({ op: v.literal('curator'), ownerId: uuid, memberId: uuid, allow: v.boolean() }),
]);
const request = v.strictObject({
  viewer: uuid,
  locale: v.picklist(locales),
  task: v.variant('kind', [
    v.strictObject({ kind: v.literal('access') }),
    v.strictObject({ kind: v.literal('licenses'), ownerId: uuid, before: v.optional(uuid), orderId: v.optional(uuid) }),
    v.strictObject({ kind: v.literal('members'), ids: v.pipe(v.array(uuid), v.minLength(1), v.maxLength(12)) }),
    v.strictObject({
      kind: v.literal('page'),
      ownerId: uuid,
      entryId: v.optional(uuid),
      after: v.optional(uuid),
      query: v.optional(text(96)),
      project: v.optional(text(96)),
    }),
    v.strictObject({ kind: v.literal('command'), key: uuid, command }),
    v.strictObject({ kind: v.literal('upload'), ...transfer, data: text(350000) }),
    v.strictObject({ kind: v.literal('file'), ...transfer, project: v.optional(text(96)) }),
  ]),
});
export type TeamCommand = v.InferOutput<typeof command>;
export type TeamTask = v.InferOutput<typeof request>['task'];
export type TeamResult =
  | { kind: 'access'; write: boolean; upload: boolean; download: boolean }
  | { kind: 'page'; page: AssetWorkspacePage }
  | { kind: 'licenses'; ownerId: string; licenses: NonNullable<AssetWorkspacePage['licenses']> }
  | { kind: 'members'; accounts: AccountChoice[] }
  | { kind: 'receipt'; receipt: AssetWorkspaceReceipt }
  | { kind: 'uploaded'; received: number }
  | { kind: 'file'; file: ShopChunk }
  | { kind: 'denied' | 'conflict' | 'unavailable' };
function refuse(status: number): TeamResult {
  return {
    kind:
      status === 400 || status === 413 || status === 409 || status === 422
        ? 'conflict'
        : status === 401 || status === 403 || status === 404
          ? 'denied'
          : 'unavailable',
  };
}
export const workspaceRequest = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(request, input))
  .handler(async ({ data }): Promise<TeamResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    setResponseHeader('x-robots-tag', 'noindex, nofollow');
    const req = getRequest();
    if ((await prepareSession(req, env as Partial<SessionEnv>)) || sessionSubject(req) !== data.viewer)
      return { kind: 'denied' };
    const credential = viewerCredential(req);
    if (!credential) return { kind: 'denied' };
    const client = kernelClient(data.locale, credential),
      api = client.assetWorkspace;
    const fetch = { cache: 'no-store', redirect: 'manual', signal: req.signal } as const;
    const task = data.task;
    try {
      if (task.kind === 'access') {
        const result = await client.viewerActions.post(
          { resources: [{ type: 'access.account', id: data.viewer }] },
          { fetch },
        );
        const owner = result.data?.resources.find((row) => row.id === data.viewer && row.type === 'access.account');
        const operations = new Set(
          owner && 'viewerActions' in owner ? owner.viewerActions.flatMap((action) => action.operations) : [],
        );
        if (!operations.has('asset_workspace.page')) return { kind: 'denied' };
        return {
          kind: 'access',
          write: operations.has('asset_workspace.change'),
          upload: operations.has('asset_workspace.upload'),
          download: operations.has('asset_workspace.file'),
        };
      }
      if (task.kind === 'members') {
        // Supplement an existing roster with public names only. Changes always recheck membership.
        const identities = await readPageAuthors(kernelClient(data.locale), task.ids, req.signal);
        const accounts: AccountChoice[] = [];
        for (const person of Object.values(identities ?? {})) {
          if (person.state !== 'active') continue;
          const { id, kind, displayName, handle } = person;
          accounts.push({ id, kind, displayName, handle });
        }
        return { kind: 'members', accounts };
      }
      if (task.kind === 'licenses') {
        const result = await api.get({
          query: {
            ownerId: task.ownerId,
            view: 'licenses',
            ...(task.before ? { before: task.before } : {}),
            ...(task.orderId ? { orderId: task.orderId } : {}),
          },
          fetch,
        });
        const page = result.data;
        if (!page?.licenses || page.ownerId !== task.ownerId || page.role !== 'owner') return refuse(result.status);
        return { kind: 'licenses', ownerId: page.ownerId, licenses: page.licenses };
      }
      if (task.kind === 'page') {
        const result = await api.get({
          query: {
            ownerId: task.ownerId,
            ...(task.entryId ? { entryId: task.entryId } : {}),
            ...(task.after ? { after: task.after } : {}),
            ...(task.project ? { project: task.project } : {}),
            ...(task.query ? { query: task.query } : {}),
          },
          fetch,
        });
        return result.data ? { kind: 'page', page: result.data } : refuse(result.status);
      }
      if (task.kind === 'command') {
        const input = task.command;
        let body: AssetWorkspaceCommand;
        if (input.op === 'add') {
          const { subjectId, ...item } = input.item;
          body = { ...input, item: { ...item, ...(subjectId ? { subjectId } : {}) } };
        } else body = input;
        const result = await api.post(body, { headers: { 'idempotency-key': JSON.stringify(task.key) }, fetch });
        return result.data ? { kind: 'receipt', receipt: result.data } : refuse(result.status);
      }
      if (task.kind === 'upload') {
        const { kind, ...bytes } = task;
        const result = await api.upload.post(bytes, { fetch });
        return result.data ? { kind: 'uploaded', received: result.data.received } : refuse(result.status);
      }
      const { kind, project, ...pin } = task;
      const result = await api.file.post({ ...pin, ...(project ? { project } : {}) }, { fetch });
      return result.data ? { kind: 'file', file: result.data } : refuse(result.status);
    } catch {
      return { kind: 'unavailable' };
    }
  });

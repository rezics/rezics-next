import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import type { SessionEnv } from '../../session/client';
import { prepareSession, viewerCredential, sessionSubject } from '../../session/request';
import { realmPolicyFields } from '../realm-policy';

const target = v.variant('kind', [
  v.strictObject({ kind: v.literal('realm'), id: v.pipe(v.string(), v.uuid()) }),
  v.strictObject({ kind: v.literal('address'), address: v.pipe(v.string(), v.minLength(1), v.maxLength(128)) }),
]);
const input = v.strictObject({ target, reader: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(128))) });
// A successful full read owns public Realms. An introduction never carries a Home or a private summary.
const introduction = v.object({
  realmId: v.pipe(v.string(), v.uuid()),
  address: v.nullable(v.string()),
  title: v.string(),
  publicDescription: v.string(),
  visibility: v.literal('protected'),
  discoverability: v.picklist(['listed', 'unlisted']),
  joinPolicy: realmPolicyFields.joinPolicy,
});
export type RealmIntroduction = v.InferOutput<typeof introduction>;

export const previewRealm = createServerFn({ method: 'GET' })
  .validator((data: unknown) => v.parse(input, data))
  .handler(async ({ data }) => {
    setResponseHeader('Cache-Control', 'private, no-store');
    const request = getRequest();
    if (data.reader) await prepareSession(request, env as Partial<SessionEnv>);
    const authorization = data.reader ? viewerCredential(request) : null;
    if (data.reader && (!authorization || sessionSubject(request) !== data.reader)) return null;
    const options = { ...(authorization ? { headers: { authorization } } : {}), fetch: { cache: 'no-store' as const } };
    const client = kernelClient();
    const link = data.target;
    const result =
      link.kind === 'realm'
        ? await client.realms({ realmId: link.id }).preview.get(options)
        : await client.realmAddresses({ address: link.address }).preview.get(options);
    if (result.status !== 200 || result.error) return null;
    const parsed = v.safeParse(introduction, result.data);
    if (!parsed.success || parsed.output.joinPolicy === 'open') return null;
    const value = parsed.output;
    if (link.kind === 'realm' ? value.realmId !== link.id : value.address !== link.address.toLowerCase()) return null;
    return value;
  });

export const validPreviewTarget = (value: unknown) => v.is(target, value);

import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';

const identity = v.pipe(v.string(), v.uuid());
const address = { subjectId: identity, reader: identity };
const configuration = v.strictObject({
  revision: v.nullable(identity),
  sourceRealmIds: v.pipe(v.array(identity), v.maxLength(4)),
  officialRealmId: v.nullable(identity),
});
const readSchema = v.strictObject(address);
const writeSchema = v.strictObject({ ...address, key: identity, configuration });

type Configuration = v.InferOutput<typeof configuration> & { withheld: boolean };
export type RealmSettingsResult =
  | { kind: 'current'; configuration: Configuration }
  | { kind: 'hidden' | 'unavailable' | 'conflict' };

async function connection(reader: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  await prepareSession(request, env as Partial<SessionEnv>);
  const authorization = viewerCredential(request);
  if (!authorization || sessionSubject(request) !== reader) return null;
  return kernelClient(undefined, authorization);
}

export const readSubjectCommunityRealmSettings = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(readSchema, value))
  .handler(async ({ data }): Promise<RealmSettingsResult> => {
    try {
      const client = await connection(data.reader);
      if (!client) return { kind: 'hidden' };
      const result = await client.subjects({ id: data.subjectId })['community-realms'].config.get();
      if ([401, 403, 404].includes(result.status)) return { kind: 'hidden' };
      return result.data ? { kind: 'current', configuration: result.data } : { kind: 'unavailable' };
    } catch {
      return { kind: 'unavailable' };
    }
  });

export const saveSubjectCommunityRealmSettings = createServerFn({ method: 'POST' })
  .validator((value: unknown) => v.parse(writeSchema, value))
  .handler(async ({ data }): Promise<RealmSettingsResult> => {
    try {
      const client = await connection(data.reader);
      if (!client) return { kind: 'hidden' };
      const result = await client.subjects({ id: data.subjectId })['community-realms'].config.put(data.configuration, {
        headers: { 'idempotency-key': JSON.stringify(data.key) },
      });
      if ([401, 403, 404].includes(result.status)) return { kind: 'hidden' };
      if ([409, 412].includes(result.status)) return { kind: 'conflict' };
      return result.data ? { kind: 'current', configuration: result.data } : { kind: 'unavailable' };
    } catch {
      return { kind: 'unavailable' };
    }
  });

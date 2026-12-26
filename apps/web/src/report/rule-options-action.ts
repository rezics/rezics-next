import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { kernelClient } from '../kernel/client';
import { readWithin } from '../kernel/read-deadline';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { isPublicationScopeId } from '../threads/publication-scope';
import { readReportRuleOptions, type ReportRuleOptions } from './rule-options';

const query = v.strictObject({
  source: v.strictObject({ kind: v.picklist(['place', 'thread', 'post']), id: v.custom<string>(isPublicationScopeId) }),
  viewerId: v.nullable(v.pipe(v.string(), v.uuid())),
});

export const loadReportRules = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(query, input))
  .handler(async ({ data }): Promise<ReportRuleOptions> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    let authorization: string | undefined;
    if (data.viewerId) {
      await prepareSession(request, env as Partial<SessionEnv>);
      const credential = viewerCredential(request);
      if (!credential || sessionSubject(request) !== data.viewerId) return { state: 'unavailable' };
      authorization = credential;
    }
    const client = kernelClient(undefined, authorization);
    try {
      return await readWithin((signal) => readReportRuleOptions(client, data.source, signal), request.signal, 3000);
    } catch {
      return { state: 'unavailable' };
    }
  });

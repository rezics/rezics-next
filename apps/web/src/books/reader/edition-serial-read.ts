import { createServerFn } from '@tanstack/react-start';
import { getRequest } from '@tanstack/react-start/server';
import * as v from 'valibot';
import { kernelClient } from '../../kernel/client';
import { locales } from '../../paraglide/runtime.js';
import { candidateAuthorization } from '../../subject/candidate-admission';
import { readHostedDiscovery } from './discovery';
import { createHostedCatalogueApi, hostedId, type HostedEstimates } from './native-api';

export type SerialChoice = {
  catalogueId: string;
  title: string;
  release: string;
  sourceRevisionId: string;
};
export type EditionSerial = SerialChoice & {
  edition: string;
  cursor: string | null;
  openingRevision: string;
  estimates: HostedEstimates;
  observedAt: number;
};
type Result = { items: SerialChoice[]; nextCursor: string | null } | EditionSerial | null;

const request = v.strictObject({
  expectedReader: v.pipe(v.string(), v.minLength(1), v.maxLength(1024)),
  locale: v.picklist(locales),
  edition: hostedId,
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
  choice: v.nullable(v.strictObject({ catalogueId: hostedId, refresh: v.boolean() })),
});

/** The session guards the editor visit only. Both Kernel reads must see exactly what a guest sees. */
export const readEditionSerial = createServerFn({ method: 'GET' })
  .validator((value: unknown) => v.parse(request, value))
  .handler(async ({ data }): Promise<Result> => {
    if (!(await candidateAuthorization(data.expectedReader))) return null;
    const { edition, cursor, choice } = data;
    const client = kernelClient(data.locale);
    const { signal } = getRequest();
    let linked: SerialChoice | undefined;
    if (!choice || choice.refresh) {
      const page = await readHostedDiscovery(client, null, edition, cursor ?? undefined, signal);
      if (page.state !== 'ready') return null;
      const { items, nextCursor } = page.value;
      if (nextCursor && cursor === nextCursor) return null;
      const originals = items.flatMap(({ catalogueId, title, revisionId, sourceRevisionId, threadId }) =>
        threadId === null && title?.trim() && sourceRevisionId
          ? [{ catalogueId, title, release: revisionId, sourceRevisionId }]
          : [],
      );
      if (new Set(originals.map(({ catalogueId }) => catalogueId)).size !== originals.length) return null;
      if (!choice) return { items: originals, nextCursor };
      linked = originals.find((item) => item.catalogueId === choice.catalogueId);
      if (!linked) return null;
    }
    const current = await createHostedCatalogueApi(client, null, signal).catalogue(choice.catalogueId, {
      kind: 'publication',
      includeTitle: '1',
      includeEstimates: '1',
    });
    if (current.state !== 'ready') return null;
    const { catalogueId, title, revisionId: release, sourceRevisionId, openingRevision, estimates } = current.value;
    if (!openingRevision || !title?.trim() || !sourceRevisionId || !estimates) return null;
    if (
      linked &&
      (title !== linked.title || release !== linked.release || sourceRevisionId !== linked.sourceRevisionId)
    )
      return null;
    return {
      edition,
      cursor,
      catalogueId,
      title,
      release,
      sourceRevisionId,
      openingRevision,
      estimates,
      observedAt: Date.now(),
    };
  });

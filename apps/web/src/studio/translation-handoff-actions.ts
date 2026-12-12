import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { canonicalLanguageKey } from '@rezics/definitions/language';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import {
  hostedId,
  hostedOutlineWindowPage,
  hostedRevision,
  sameHostedTarget,
  type HostedTarget,
} from './hosted-contract';
import { createHostedBookNative } from './hosted-native';

const languageKey = v.pipe(
  v.string(),
  v.check((value) => canonicalLanguageKey(value) === value),
);
const handoffRequest = v.pipe(
  v.strictObject({
    accountId: hostedId,
    catalogueId: hostedId,
    draftRevisionId: hostedId,
    handoffRevisionId: hostedId,
    sourceLanguage: languageKey,
    targetLanguage: languageKey,
    cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
  }),
  v.check(
    (input) => input.handoffRevisionId !== input.draftRevisionId && input.sourceLanguage !== input.targetLanguage,
  ),
);

export type TranslationHandoffRequest = v.InferOutput<typeof handoffRequest>;

type HandoffItem = Readonly<{
  occurrenceId: string;
  title: string;
  source: HostedTarget;
  previousSource: HostedTarget | null;
  translation: HostedTarget | null;
  status: 'source-unconfirmed' | 'translation-unobserved' | 'older' | 'translation-unconfirmed';
}>;

export type TranslationHandoffPage = Readonly<{
  items: readonly HandoffItem[];
  nextCursor: string | null;
}>;

type HandoffResult = { kind: 'ready'; page: TranslationHandoffPage } | { kind: 'stale' | 'unavailable' };
const pageSize = 5;

export const readTranslationHandoff = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(handoffRequest, input))
  .handler(async ({ data }): Promise<HandoffResult> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    try {
      await prepareSession(request, env as Partial<SessionEnv>);
      const accountId = sessionSubject(request);
      const credential = viewerCredential(request);
      if (!accountId || accountId !== data.accountId || !credential || !hasKernelOrigin())
        return { kind: 'unavailable' };

      const client = kernelClient(undefined, credential);
      const owner = createHostedBookNative(client);
      const { catalogueId, draftRevisionId, handoffRevisionId, sourceLanguage, targetLanguage, cursor } = data;
      const first = await owner.readOwn(accountId, catalogueId, request.signal);
      if (!first.ok) return { kind: 'unavailable' };
      if (first.value.item.headRevisionId !== draftRevisionId) return { kind: 'stale' };

      const book = client.hostedCatalogues({ id: catalogueId });
      const fetch = { signal: request.signal, cache: 'no-store', redirect: 'manual' } as const;
      const exactDraft = (value: v.InferOutput<typeof hostedRevision>, revisionId: string) =>
        value.catalogueId === catalogueId &&
        value.kind === 'structure' &&
        value.revisionId === revisionId &&
        value.sourceRevisionId === null;
      const historical = await book.get({ fetch, query: { kind: 'structure', revisionId: handoffRevisionId } });
      const parsedHistory = v.safeParse(hostedRevision, historical.data);
      if (
        historical.error ||
        historical.status !== 200 ||
        !parsedHistory.success ||
        !exactDraft(parsedHistory.output, handoffRevisionId)
      )
        return { kind: 'unavailable' };

      const outline = await book.outline.get({
        fetch,
        query: {
          kind: 'structure',
          revisionId: draftRevisionId,
          limit: String(pageSize),
          ...(cursor ? { cursor } : {}),
        },
      });
      const parsedOutline = v.safeParse(hostedOutlineWindowPage, outline.data);
      if (
        outline.error ||
        outline.status !== 200 ||
        !parsedOutline.success ||
        !exactDraft(parsedOutline.output, draftRevisionId) ||
        parsedOutline.output.items.length > pageSize ||
        (cursor !== null && parsedOutline.output.nextCursor === cursor)
      )
        return { kind: 'unavailable' };

      async function readPin(occurrenceId: string, revisionId: string, language?: string) {
        const response = await book.occurrences({ occurrenceId }).metadata.get({
          fetch,
          query: { kind: 'structure', revisionId, ...(language === undefined ? {} : { language }) },
        });
        // Missing occurrences and withheld targets can both leave the handoff without evidence.
        if (response.status === 404) return null;
        if (response.status !== 200 || response.error || !response.data)
          throw new Error('Unavailable chapter metadata');
        const { catalogueId, revisionId: resolvedId, kind, sourceRevisionId, occurrence } = response.data;
        const parsed = v.safeParse(hostedOutlineWindowPage, {
          catalogueId,
          revisionId: resolvedId,
          kind,
          sourceRevisionId,
          items: [occurrence],
          nextCursor: null,
        });
        if (
          !parsed.success ||
          !exactDraft(parsed.output, revisionId) ||
          parsed.output.items[0]?.occurrenceId !== occurrenceId
        )
          throw new Error('Mismatched chapter metadata');
        const item = parsed.output.items[0];
        return item?.kind === 'chapter' && item.availability === 'available' ? item : null;
      }

      const items: HandoffItem[] = [];
      for (const item of parsedOutline.output.items) {
        if (item.kind !== 'chapter' || item.availability !== 'available' || item.selectedLanguage !== sourceLanguage)
          continue;
        const { occurrenceId, title, target: source } = item;
        const prior = await readPin(occurrenceId, handoffRevisionId);
        const previousSource = prior?.selectedLanguage === sourceLanguage ? prior.target : null;
        if (previousSource && sameHostedTarget(previousSource, source)) continue;
        const current = await readPin(occurrenceId, draftRevisionId, targetLanguage);
        // Language preference can return the canonical body. Only the explicitly selected tag proves a translation.
        const translation = current?.selectedLanguage === targetLanguage ? current.target : null;
        let status: HandoffItem['status'] = 'source-unconfirmed';
        if (previousSource) {
          status = 'translation-unobserved';
          if (translation) {
            const priorTranslation = await readPin(occurrenceId, handoffRevisionId, targetLanguage);
            status =
              priorTranslation?.selectedLanguage === targetLanguage &&
              sameHostedTarget(priorTranslation.target, translation)
                ? 'older'
                : 'translation-unconfirmed';
          }
        }
        items.push({ occurrenceId, title, source, previousSource, translation, status });
      }
      const final = await owner.readOwn(accountId, catalogueId, request.signal, first.value.viewer);
      if (!final.ok) return { kind: 'unavailable' };
      if (final.value.item.headRevisionId !== draftRevisionId) return { kind: 'stale' };
      return { kind: 'ready', page: { items, nextCursor: parsedOutline.output.nextCursor } };
    } catch {
      return { kind: 'unavailable' };
    }
  });

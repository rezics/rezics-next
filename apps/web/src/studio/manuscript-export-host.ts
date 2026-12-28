import type { KernelClient } from '@rezics/client';
import * as v from 'valibot';
import type { StudioResult } from './contract';
import {
  hostedDraftLanguageMetadata,
  hostedId,
  hostedOutlineWindowPage,
  hostedOwnerBookResponse,
  hostedOwnerViewer,
  hostedRoute,
  sameHostedViewer,
} from './hosted-contract';
import { manuscriptView, manuscriptViewIssue } from './manuscript-document';
import { ManuscriptExportJob, type ManuscriptExportReaders } from './manuscript-export-job';
import { ExportStopped, type ExportOptions } from './manuscript-export-text';

export { ExportStopped };
export type { ExportOptions, ExportIssue, ManuscriptTextKind } from './manuscript-export-text';
export type { CopyProgress, ManuscriptReview, ManuscriptPreview } from './manuscript-export-job';

const selectionSchema = v.strictObject({
  viewer: hostedOwnerViewer,
  catalogueId: hostedId,
  headRevisionId: hostedId,
  documentRevisionId: hostedId,
});
export type ManuscriptExportSelection = v.InferOutput<typeof selectionSchema>;

function decode<S extends v.GenericSchema>(
  schema: S,
  response: { status: number; data?: unknown; error?: unknown },
): StudioResult<v.InferOutput<S>> {
  const { status } = response;
  if (status === 401 || status === 403 || status === 410) throw new ExportStopped('denied');
  if (status === 404) return { ok: false, error: { kind: 'unavailable', notFound: true, message: '' } };
  if ([400, 409, 412, 422].includes(status)) throw new ExportStopped('stale');
  if (status !== 200 || response.error) throw new ExportStopped('unavailable');
  const parsed = v.safeParse(schema, response.data);
  if (!parsed.success) throw new ExportStopped('unavailable');
  return { ok: true, value: parsed.output };
}

/** The trusted host supplies one admitted author client and owns the lifetime of the private grant.
 * Never expose the client, the job or a whole review as a model tool result. */
export function createManuscriptExport(
  client: KernelClient,
  selection: ManuscriptExportSelection,
  options: ExportOptions,
  current: () => boolean,
) {
  const parsed = v.safeParse(selectionSchema, selection);
  if (!parsed.success) throw new ExportStopped('denied');
  const { viewer, catalogueId, headRevisionId, documentRevisionId } = parsed.output;
  const home = hostedRoute(viewer.accountId);
  if (
    !Number.isSafeInteger(viewer.authnEpoch) ||
    [catalogueId, headRevisionId, documentRevisionId].some((id) => hostedRoute(id) !== home)
  )
    throw new ExportStopped('denied');

  const fetchOptions = (signal: AbortSignal) => ({ signal, cache: 'no-store' as const, redirect: 'manual' as const });
  const readers: ManuscriptExportReaders = {
    async readOwn(_expected, _id, signal) {
      const result = decode(
        hostedOwnerBookResponse,
        await client
          .accounts({ accountId: viewer.accountId })
          .hostedCatalogues({ id: catalogueId })
          .get({ fetch: fetchOptions(signal) }),
      );
      if (!result.ok) return result;
      const { item } = result.value;
      if (!sameHostedViewer(result.value.viewer, viewer) || item.catalogueId !== catalogueId || item.threadId !== null)
        throw new ExportStopped('denied');
      if (item.headRevisionId !== headRevisionId || item.documentRevisionId !== documentRevisionId)
        throw new ExportStopped('stale');
      return result;
    },
    async readOutline({ cursor }, signal) {
      return decode(
        hostedOutlineWindowPage,
        await client.hostedCatalogues({ id: catalogueId }).outline.get({
          query: { kind: 'structure', revisionId: headRevisionId, limit: '20', ...(cursor === null ? {} : { cursor }) },
          fetch: fetchOptions(signal),
        }),
      );
    },
    async readLanguage({ occurrenceId, query }, signal) {
      return decode(
        hostedDraftLanguageMetadata,
        await client
          .hostedCatalogues({ id: catalogueId })
          .occurrences({ occurrenceId })
          .metadata.get({
            query: { kind: 'structure', revisionId: headRevisionId, language: query.language },
            fetch: fetchOptions(signal),
          }),
      );
    },
    async readDocument({ documentId, revisionId }, signal) {
      if (hostedRoute(documentId) !== home || hostedRoute(revisionId) !== home) throw new ExportStopped('stale');
      const result = decode(
        manuscriptView,
        await client
          .manuscripts({ catalogueId })
          .documents({ documentId })
          .get({ query: { revisionId }, fetch: fetchOptions(signal) }),
      );
      if (!result.ok) return result;
      const issue = await manuscriptViewIssue(result.value, viewer.accountId, { catalogueId, documentId, revisionId });
      if (issue) throw new ExportStopped(issue);
      return result;
    },
  };
  const job = new ManuscriptExportJob(catalogueId, viewer, options, current, readers);
  return Object.freeze({
    prepare: job.prepare.bind(job),
    preview: job.preview.bind(job),
    deliver: job.deliver.bind(job),
  });
}

import type { KernelClient } from '@rezics/client';
import { decodeJwt } from 'jose';
import * as v from 'valibot';
import { editionDocumentDigest } from '../content-editions/edition-model';
import { isPlatformClosedError } from '../kernel/platform-closed';
import { m } from '../paraglide/messages.js';
import { getLocale, locales } from '../paraglide/runtime.js';
import type { StudioResult } from './contract';
import {
  hostedDocumentTarget,
  hostedId,
  hostedKey,
  hostedOwnerViewer,
  sameHostedViewer,
  validOpeningSelection,
  type HostedOwnerViewer,
} from './hosted-contract';
import { hostedFailure } from './hosted-native';
import { hostedRoute } from './hosted-structure';
import {
  createBookInput,
  createDocumentInput,
  listDocumentsInput,
  listRevisionsInput,
  manuscriptPage,
  manuscriptView,
  readDocumentInput,
  reviseDocumentInput,
  setVisibilityInput,
  type ManuscriptInput,
  type ManuscriptPage,
  type ManuscriptPort,
  type ManuscriptReceipt,
} from './manuscript-contract';

// Compare the current Website session only. Kernel authenticates this same bearer and authorizes every call.
export function manuscriptSessionViewer(accountId: string | undefined, credential: string): HostedOwnerViewer | null {
  if (!accountId || !credential.startsWith('Bearer ')) return null;
  try {
    const { sub, authn_epoch: epoch } = decodeJwt(credential.slice(7));
    return sub === accountId && typeof epoch === 'number' && Number.isSafeInteger(epoch) && epoch > 0
      ? { accountId, authnEpoch: epoch }
      : null;
  } catch {
    return null;
  }
}

const fetchOptions = (signal: AbortSignal) => ({ signal, cache: 'no-store' as const, redirect: 'manual' as const });
const commandOptions = (signal: AbortSignal, key: string) => ({
  fetch: fetchOptions(signal),
  headers: { 'idempotency-key': JSON.stringify(key) },
});
const conditionalOptions = (signal: AbortSignal, key: string, revisionId: string) => {
  const options = commandOptions(signal, key);
  return { ...options, headers: { ...options.headers, 'if-match': JSON.stringify(revisionId) } };
};
const documentBody = (body: ManuscriptInput) => ({ ...body, subjectIds: [...body.subjectIds] });

type Address = { catalogueId?: string; documentId?: string; revisionId?: string; expectedRevisionId?: string };
type Response = { status: number; data?: unknown; error?: unknown };
const commandProblem = v.object({
  value: v.object({ status: v.number(), code: v.string(), effect_status: v.string() }),
});

export const eraseDocumentInput = v.strictObject({
  catalogueId: hostedId,
  documentId: hostedId,
  expectedRevisionId: hostedId,
  expectedViewer: hostedOwnerViewer,
  locale: v.picklist(locales),
  idempotencyKey: hostedKey,
});
export const eraseDocumentReceipt = v.strictObject({
  securityRevision: v.pipe(
    v.string(),
    v.regex(/^[1-9][0-9]{0,18}$/),
    v.check((value) => value.length < 19 || value <= '9223372036854775807'),
  ),
});
type EraseTransport = {
  eraseDocument(
    data: v.InferOutput<typeof eraseDocumentInput>,
    signal: AbortSignal,
  ): Promise<StudioResult<v.InferOutput<typeof eraseDocumentReceipt>>>;
};

/** A single admitted author client. Every operation uses only the manuscript routes. */
export function createManuscriptNative(
  client: KernelClient,
  viewer: HostedOwnerViewer,
  locale = getLocale(),
): ManuscriptPort<[]> & EraseTransport {
  const options = { locale };
  const unavailable = () => hostedFailure('unavailable', m.studio_document_unavailable({}, options));
  const uncertain = () => hostedFailure('uncertain', m.studio_result_unknown({}, options));
  const invalid = () => hostedFailure('invalid', m.studio_document_invalid({}, options));
  const denied = () => hostedFailure('denied', m.studio_book_denied({}, options));

  function failure(status: number, write: boolean, error?: unknown) {
    if (status === 401 || status === 403) return denied();
    if (status === 404) return unavailable();
    if (status === 412) return hostedFailure('stale', m.studio_document_stale({}, options));
    if (!write && (status === 400 || status === 409))
      return hostedFailure('stale', m.studio_inventory_stale({}, options));
    if (status === 409) return hostedFailure('invalid', m.studio_media_unavailable({}, options));
    if (status === 400 || status === 413 || status === 422) return invalid();
    if (write && v.is(commandProblem, error) && error.value.status === status) {
      const problem = error.value;
      // An applied command with an erased receipt can never be recovered by another replay.
      if (status === 410 && problem.code === 'command_result_erased' && problem.effect_status === 'applied')
        return hostedFailure('withdrawn', m.studio_visit_ended({}, options));
      if ((status === 429 || status >= 500) && problem.effect_status === 'not_applied')
        return hostedFailure('unavailable', m.studio_document_operation_unavailable({}, options));
    }
    return write ? uncertain() : unavailable();
  }

  function sameHome({ catalogueId, documentId, revisionId, expectedRevisionId }: Address) {
    const home = hostedRoute(viewer.accountId);
    return [catalogueId, documentId, revisionId, expectedRevisionId].every(
      (id) => id === undefined || hostedRoute(id) === home,
    );
  }

  function guard(data: Address & { expectedViewer: HostedOwnerViewer }, signal: AbortSignal) {
    if (!sameHostedViewer(viewer, data.expectedViewer)) return denied();
    if (signal.aborted) return unavailable();
    if (!sameHome(data)) return invalid();
  }

  async function page(
    data: v.InferOutput<typeof listDocumentsInput> & { documentId?: string },
    signal: AbortSignal,
  ): Promise<StudioResult<ManuscriptPage>> {
    const refusal = guard(data, signal);
    if (refusal) return refusal;
    const { catalogueId, documentId, cursor } = data;
    const request = {
      fetch: fetchOptions(signal),
      query: { limit: '20', ...(cursor === null ? {} : { cursor }) },
    };
    try {
      const documents = client.manuscripts({ catalogueId }).documents;
      const result =
        documentId === undefined
          ? await documents.get(request)
          : await documents({ documentId }).revisions.get(request);
      if (signal.aborted) return unavailable();
      if (result.error || result.status !== 200) return failure(result.status, false);
      const parsed = v.safeParse(manuscriptPage, result.data);
      if (!parsed.success || (cursor !== null && parsed.output.nextCursor === cursor)) return unavailable();
      const seen = new Set<string>();
      for (const item of parsed.output.items) {
        const id = documentId === undefined ? item.documentId : item.revisionId;
        if (
          !sameHome(item) ||
          item.catalogueId !== catalogueId ||
          seen.has(id) ||
          (documentId === undefined ? item.documentId === catalogueId : item.documentId !== documentId)
        )
          return unavailable();
        seen.add(id);
      }
      return { ok: true, value: parsed.output };
    } catch (error) {
      return isPlatformClosedError(error) ? denied() : unavailable();
    }
  }

  async function command(
    data: Address & { expectedViewer: HostedOwnerViewer; body?: ManuscriptInput },
    signal: AbortSignal,
    send: () => Promise<Response>,
  ): Promise<StudioResult<ManuscriptReceipt>> {
    const refusal = guard(data, signal);
    if (refusal) return refusal;
    const { catalogueId, documentId, expectedRevisionId, body } = data;
    try {
      const response = await send();
      if (signal.aborted) return uncertain();
      if (response.error || response.status !== (expectedRevisionId ? 200 : 201))
        return failure(response.status, true, response.error);
      const parsed = v.safeParse(hostedDocumentTarget, response.data);
      if (!parsed.success) return uncertain();
      const receipt = parsed.output;
      // A new chapter has no requested ID. Book creation and visibility always return the opening.
      const opening = catalogueId === undefined || !body;
      if (
        !sameHome(receipt) ||
        (catalogueId !== undefined && catalogueId !== receipt.catalogueId) ||
        (documentId !== undefined
          ? receipt.documentId !== documentId
          : opening !== (receipt.documentId === receipt.catalogueId)) ||
        receipt.revisionId === expectedRevisionId ||
        (body && (await editionDocumentDigest(body.body)) !== receipt.sha256) ||
        signal.aborted
      )
        return uncertain();
      return { ok: true, value: receipt };
    } catch (error) {
      return isPlatformClosedError(error) ? denied() : uncertain();
    }
  }

  return {
    async readDocument(data, signal) {
      if (!v.is(readDocumentInput, data)) return invalid();
      const refusal = guard(data, signal);
      if (refusal) return refusal;
      const { catalogueId, documentId, revisionId } = data;
      try {
        const result = await client
          .manuscripts({ catalogueId })
          .documents({ documentId })
          .get({
            query: revisionId === undefined ? {} : { revisionId },
            fetch: fetchOptions(signal),
          });
        if (signal.aborted) return unavailable();
        if (result.error || result.status !== 200) return failure(result.status, false);
        const parsed = v.safeParse(manuscriptView, result.data);
        if (!parsed.success) return unavailable();
        const value = parsed.output;
        if (
          value.authorId !== viewer.accountId ||
          value.catalogueId !== catalogueId ||
          value.documentId !== documentId ||
          (documentId !== catalogueId && value.visibility !== 'draft') ||
          !validOpeningSelection(value, value.headRevisionId) ||
          !sameHome(value) ||
          hostedRoute(value.headRevisionId) !== hostedRoute(catalogueId) ||
          value.revisionId !== (revisionId ?? value.headRevisionId) ||
          (revisionId === undefined &&
            new Headers(result.headers).get('etag') !== JSON.stringify(value.headRevisionId)) ||
          (await editionDocumentDigest(value.body)) !== value.sha256 ||
          signal.aborted
        )
          return unavailable();
        return { ok: true, value };
      } catch (error) {
        return isPlatformClosedError(error) ? denied() : unavailable();
      }
    },
    async listDocuments(data, signal) {
      return v.is(listDocumentsInput, data) ? page(data, signal) : invalid();
    },
    async listRevisions(data, signal) {
      return v.is(listRevisionsInput, data) ? page(data, signal) : invalid();
    },
    async createBook(data, signal) {
      if (!v.is(createBookInput, data)) return invalid();
      return command(data, signal, () =>
        client.manuscripts.post(documentBody(data.body), commandOptions(signal, data.idempotencyKey)),
      );
    },
    async createDocument(data, signal) {
      if (!v.is(createDocumentInput, data)) return invalid();
      return command(data, signal, () =>
        client
          .manuscripts({ catalogueId: data.catalogueId })
          .documents.post(documentBody(data.body), commandOptions(signal, data.idempotencyKey)),
      );
    },
    async reviseDocument(data, signal) {
      if (!v.is(reviseDocumentInput, data)) return invalid();
      return command(data, signal, () =>
        client
          .manuscripts({ catalogueId: data.catalogueId })
          .documents({ documentId: data.documentId })
          .put(
            {
              ...documentBody(data.body),
              ...(data.titleFromRevisionId ? { titleFromRevisionId: data.titleFromRevisionId } : {}),
              ...(data.replaceErasedTitle ? { replaceErasedTitle: true as const } : {}),
            },
            conditionalOptions(signal, data.idempotencyKey, data.expectedRevisionId),
          ),
      );
    },
    async eraseDocument(data, signal) {
      if (!v.is(eraseDocumentInput, data)) return invalid();
      const refusal = guard(data, signal);
      if (refusal) return refusal;
      const { catalogueId, documentId, idempotencyKey, expectedRevisionId } = data;
      try {
        // A committed erasure closes private reads. Only the identical command can recover its receipt.
        const response = await client
          .manuscripts({ catalogueId })
          .documents({ documentId })
          .$erase.post({}, conditionalOptions(signal, idempotencyKey, expectedRevisionId));
        if (signal.aborted) return uncertain();
        if (response.error || response.status !== 200) return failure(response.status, true, response.error);
        const receipt = v.safeParse(eraseDocumentReceipt, response.data);
        return receipt.success ? { ok: true, value: receipt.output } : uncertain();
      } catch (error) {
        return isPlatformClosedError(error) ? denied() : uncertain();
      }
    },
    async setVisibility(data, signal) {
      if (!v.is(setVisibilityInput, data)) return invalid();
      return command(data, signal, () =>
        client
          .manuscripts({ catalogueId: data.catalogueId })
          .visibility.put(
            { visibility: data.visibility },
            conditionalOptions(signal, data.idempotencyKey, data.expectedRevisionId),
          ),
      );
    },
  };
}

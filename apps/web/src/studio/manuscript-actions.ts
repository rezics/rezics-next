import { createServerFn, createServerOnlyFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { MediaProblem } from '../media/kernel';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import type { SessionEnv } from '../session/client';
import { prepareSession, requestCsrfToken, sessionSubject, viewerCredential } from '../session/request';
import type { StudioResult } from './contract';
import { sameHostedViewer, type HostedOwnerViewer } from './hosted-contract';
import { hostedFailure } from './hosted-native';
import {
  createBookInput,
  createDocumentInput,
  listDocumentsInput,
  listRevisionsInput,
  readDocumentInput,
  reviseDocumentInput,
  setVisibilityInput,
  type ManuscriptNative,
} from './manuscript-contract';
import { createManuscriptNative, manuscriptSessionViewer } from './manuscript-native';

type Visit = { expectedViewer: HostedOwnerViewer; locale?: Locale | undefined };

function parse<S extends v.GenericSchema>(schema: S, input: unknown): v.InferOutput<S> | null {
  const parsed = v.safeParse(schema, input);
  return parsed.success ? parsed.output : null;
}

const admitted = createServerOnlyFn(async function <Input extends Visit, Output>(
  data: Input | null,
  run: (
    native: ReturnType<typeof createManuscriptNative>,
    input: Input,
    signal: AbortSignal,
    credential: string,
  ) => Promise<StudioResult<Output>>,
): Promise<StudioResult<Output>> {
  setResponseHeader('cache-control', 'private, no-store');
  const options = { locale: data?.locale ?? getLocale() };
  if (!data) return hostedFailure('invalid', m.studio_document_invalid({}, options));
  const request = getRequest();
  const denied = () => hostedFailure('denied', m.studio_authorization_changed({}, options));
  try {
    // Resolves the session and enforces Origin and CSRF before any command can reach Content.
    await prepareSession(request, env as Partial<SessionEnv>);
  } catch (error) {
    return error instanceof MediaProblem && error.problem.status === 403
      ? denied()
      : hostedFailure('unavailable', m.studio_workspace_unavailable({}, options));
  }
  const credential = viewerCredential(request);
  if (!credential) return denied();
  const viewer = manuscriptSessionViewer(sessionSubject(request), credential);
  if (!viewer || !sameHostedViewer(viewer, data.expectedViewer)) return denied();
  if ('idempotencyKey' in data) {
    const csrf = requestCsrfToken(request);
    if (request.method !== 'POST' || !csrf || csrf !== request.headers.get('x-csrf-token')) return denied();
  }
  if (!hasKernelOrigin()) return hostedFailure('unavailable', m.studio_books_service_unavailable({}, options));
  const native = createManuscriptNative(kernelClient(options.locale, credential), viewer, options.locale);
  return run(native, data, request.signal, credential);
});

const readDocument = createServerFn({ method: 'GET' })
  .validator((input: unknown) => parse(readDocumentInput, input))
  .handler(({ data }) => admitted(data, (native, input, signal) => native.readDocument(input, signal)));
const listDocuments = createServerFn({ method: 'GET' })
  .validator((input: unknown) => parse(listDocumentsInput, input))
  .handler(({ data }) => admitted(data, (native, input, signal) => native.listDocuments(input, signal)));
const listRevisions = createServerFn({ method: 'GET' })
  .validator((input: unknown) => parse(listRevisionsInput, input))
  .handler(({ data }) => admitted(data, (native, input, signal) => native.listRevisions(input, signal)));
const createBook = createServerFn({ method: 'POST' })
  .validator((input: unknown) => parse(createBookInput, input))
  .handler(({ data }) => admitted(data, (native, input, signal) => native.createBook(input, signal)));
const createDocument = createServerFn({ method: 'POST' })
  .validator((input: unknown) => parse(createDocumentInput, input))
  .handler(({ data }) => admitted(data, (native, input, signal) => native.createDocument(input, signal)));
const reviseDocument = createServerFn({ method: 'POST' })
  .validator((input: unknown) => parse(reviseDocumentInput, input))
  .handler(({ data }) => admitted(data, (native, input, signal) => native.reviseDocument(input, signal)));
const setVisibility = createServerFn({ method: 'POST' })
  .validator((input: unknown) => parse(setVisibilityInput, input))
  .handler(({ data }) => admitted(data, (native, input, signal) => native.setVisibility(input, signal)));

async function visitRequest<T>(
  data: Visit,
  signal: AbortSignal,
  send: () => Promise<StudioResult<T>>,
): Promise<StudioResult<T>> {
  const options = { locale: data.locale ?? getLocale() };
  const unavailable = () => hostedFailure('unavailable', m.studio_document_operation_unavailable({}, options));
  if (signal.aborted) return unavailable();
  try {
    const result = await send();
    if (!signal.aborted) return result;
  } catch {
    // A disconnected browser has no evidence that a submitted write failed.
  }
  return 'idempotencyKey' in data ? hostedFailure('uncertain', m.studio_result_unknown({}, options)) : unavailable();
}

export { admitted as admitManuscriptRequest, parse as parseManuscriptInput, visitRequest as manuscriptVisitRequest };

const headers = (csrfToken: string) => ({ 'X-CSRF-Token': csrfToken });

export const manuscriptNative: ManuscriptNative = {
  readDocument: (data, signal) => visitRequest(data, signal, () => readDocument({ data, signal })),
  listDocuments: (data, signal) => visitRequest(data, signal, () => listDocuments({ data, signal })),
  listRevisions: (data, signal) => visitRequest(data, signal, () => listRevisions({ data, signal })),
  createBook: (data, signal, csrf) =>
    visitRequest(data, signal, () => createBook({ data, signal, headers: headers(csrf) })),
  createDocument: (data, signal, csrf) =>
    visitRequest(data, signal, () => createDocument({ data, signal, headers: headers(csrf) })),
  reviseDocument: (data, signal, csrf) =>
    visitRequest(data, signal, () => reviseDocument({ data, signal, headers: headers(csrf) })),
  setVisibility: (data, signal, csrf) =>
    visitRequest(data, signal, () => setVisibility({ data, signal, headers: headers(csrf) })),
};

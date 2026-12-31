import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import * as v from 'valibot';
import { m } from '../paraglide/messages.js';
import { getLocale, locales, type Locale } from '../paraglide/runtime.js';
import { hasKernelOrigin, kernelClient } from '../kernel/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { sessionCsrfToken } from '../session/browser-state';
import type { SessionEnv } from '../session/client';
import type { StudioResult } from './contract';
import {
  hostedCreate,
  hostedDraftPointRequest,
  hostedPublicationPointRequest,
  type HostedPublicationPointNative,
  type HostedDraftPointNative,
  hostedId,
  hostedHistoryRequest,
  hostedOwnerBinding,
  hostedOwnerViewer,
  type HostedOwnerViewer,
  hostedKey,
  hostedPublish,
  hostedGamebookReview,
  hostedRevise,
  hostedBindLanguage,
  hostedChapterWindowRequest,
  hostedDraftLanguageRequest,
  hostedDraftBodyRequest,
  hostedSelection,
  hostedOutlineWindowRequest,
  hostedRootAppendRequest,
  type HostedRootAppendNative,
  type HostedOutlineWindowNative,
  type HostedBook,
  type HostedBookNative,
} from './hosted-contract';
import { createHostedBookNative, hostedFailure } from './hosted-native';

const uiLocale = v.optional(v.picklist(locales));

async function admitted(
  locale: Locale | undefined,
  run: (native: HostedBookNative, signal: AbortSignal) => Promise<StudioResult<HostedBook>>,
  mutation = false,
): Promise<StudioResult<HostedBook>> {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const options = { locale: locale ?? getLocale() };
  try {
    // This is also the existing Origin/CSRF boundary for server-function commands.
    await prepareSession(request, env as Partial<SessionEnv>);
    const credential = viewerCredential(request);
    if (!credential) return hostedFailure('denied', m.studio_sign_in({}, options));
    if (!hasKernelOrigin()) return hostedFailure('unavailable', m.studio_books_service_unavailable({}, options));
    return await run(createHostedBookNative(kernelClient(options.locale, credential), options.locale), request.signal);
  } catch {
    return hostedFailure(
      mutation ? 'uncertain' : 'unavailable',
      mutation ? m.studio_result_unknown({}, options) : m.studio_workspace_unavailable({}, options),
    );
  }
}

export const readHostedBook = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(v.strictObject({ ...hostedSelection.entries, locale: uiLocale }), input))
  .handler(({ data: { locale, ...selection } }) =>
    admitted(locale, (native, signal) => native.read(selection, signal)),
  );

export const createHostedBook = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(v.strictObject({ body: hostedCreate, idempotencyKey: hostedKey, locale: uiLocale }), input),
  )
  .handler(({ data }) =>
    admitted(data.locale, (native, signal) => native.create(data.body, data.idempotencyKey, signal), true),
  );

/** Bind outline reviews and mutations to the same fresh owner session as point commands. */
function admittedEdit<T>(
  input: { catalogueId: string; expectedViewer: HostedOwnerViewer; locale?: Locale | undefined },
  run: (native: ReturnType<typeof createHostedBookNative>, signal: AbortSignal) => Promise<StudioResult<T>>,
  mutation = true,
): Promise<StudioResult<T>> {
  return admittedOwner(
    input.locale,
    async (native, accountId, signal) => {
      if (input.expectedViewer.accountId !== accountId)
        return hostedFailure('denied', m.studio_book_account({}, { locale: input.locale ?? getLocale() }));
      const owner = await native.readOwn(accountId, input.catalogueId, signal, input.expectedViewer);
      if (!owner.ok) return owner;
      return run(native, signal);
    },
    mutation,
  );
}

export const reviseHostedBook = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        catalogueId: hostedId,
        expectedViewer: hostedOwnerViewer,
        body: hostedRevise,
        idempotencyKey: hostedKey,
        locale: uiLocale,
      }),
      input,
    ),
  )
  .handler(({ data }) =>
    admittedEdit(data, (native, signal) => native.revise(data.catalogueId, data.body, data.idempotencyKey, signal)),
  );

export const bindHostedChapterLanguage = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        catalogueId: hostedId,
        expectedViewer: hostedOwnerViewer,
        occurrenceId: hostedId,
        body: hostedBindLanguage,
        idempotencyKey: hostedKey,
        locale: uiLocale,
      }),
      input,
    ),
  )
  .handler(({ data }) =>
    admittedEdit(data, (native, signal) =>
      native.bindLanguage
        ? native.bindLanguage(data.catalogueId, data.occurrenceId, data.body, data.idempotencyKey, signal)
        : Promise.resolve(hostedFailure('unavailable', 'Chapter language association is unavailable.')),
    ),
  );

export const reviewHostedGamebook = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        catalogueId: hostedId,
        expectedViewer: hostedOwnerViewer,
        body: hostedGamebookReview,
        locale: uiLocale,
      }),
      input,
    ),
  )
  .handler(({ data }) =>
    admittedEdit(
      data,
      (native, signal) => native.reviewGamebook(data.catalogueId, data.body, signal, data.expectedViewer),
      false,
    ),
  );

export const publishHostedBook = createServerFn({ method: 'POST' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        catalogueId: hostedId,
        expectedViewer: hostedOwnerViewer,
        body: hostedPublish,
        idempotencyKey: hostedKey,
        locale: uiLocale,
      }),
      input,
    ),
  )
  .handler(({ data }) =>
    admittedEdit(data, (native, signal) => native.publish(data.catalogueId, data.body, data.idempotencyKey, signal)),
  );

async function admittedOwner<T>(
  locale: Locale | undefined,
  run: (
    native: ReturnType<typeof createHostedBookNative>,
    accountId: string,
    signal: AbortSignal,
  ) => Promise<StudioResult<T>>,
  mutation = false,
): Promise<StudioResult<T>> {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const options = { locale: locale ?? getLocale() };
  try {
    await prepareSession(request, env as Partial<SessionEnv>);
    const accountId = sessionSubject(request);
    const credential = viewerCredential(request);
    if (!accountId || !credential) return hostedFailure('denied', m.studio_sign_in({}, options));
    if (!hasKernelOrigin()) return hostedFailure('unavailable', m.studio_books_service_unavailable({}, options));
    return await run(
      createHostedBookNative(kernelClient(options.locale, credential), options.locale),
      accountId,
      request.signal,
    );
  } catch {
    return hostedFailure(
      mutation ? 'uncertain' : 'unavailable',
      mutation ? m.studio_result_unknown({}, options) : m.studio_workspace_unavailable({}, options),
    );
  }
}

export const readHostedDraftBody = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(v.strictObject({ ...hostedDraftBodyRequest.entries, locale: uiLocale }), input),
  )
  .handler(({ data: { locale, ...input } }) =>
    admittedOwner(locale, (native, accountId, signal) =>
      input.expectedViewer.accountId === accountId
        ? native.readDraftBody(input, signal)
        : Promise.resolve(hostedFailure('denied', m.studio_book_account({}, { locale: locale ?? getLocale() }))),
    ),
  );

export const readHostedChapterWindow = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(v.strictObject({ ...hostedChapterWindowRequest.entries, locale: uiLocale }), input),
  )
  .handler(({ data: { locale, ...input } }) =>
    admittedOwner(locale, (native, accountId, signal) =>
      input.expectedViewer.accountId === accountId
        ? native.readChapterWindow(input, signal)
        : Promise.resolve(hostedFailure('denied', m.studio_book_account({}, { locale: locale ?? getLocale() }))),
    ),
  );

export const readHostedDraftLanguages = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(v.strictObject({ ...hostedDraftLanguageRequest.entries, locale: uiLocale }), input),
  )
  .handler(({ data: { locale, ...input } }) =>
    admittedOwner(locale, (native, accountId, signal) =>
      input.expectedViewer.accountId === accountId
        ? native.readDraftLanguages(input, signal)
        : Promise.resolve(hostedFailure('denied', m.studio_book_account({}, { locale: locale ?? getLocale() }))),
    ),
  );

const ownerInventoryRequest = v.strictObject({
  accountId: v.optional(hostedId),
  locale: uiLocale,
  expected: v.optional(hostedOwnerBinding),
  cursor: v.nullable(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
});
export const listHostedBooks = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(ownerInventoryRequest, input))
  .handler(({ data }) =>
    admittedOwner(data.locale, (native, accountId, signal) =>
      data.accountId && data.accountId !== accountId
        ? Promise.resolve(
            hostedFailure('denied', m.studio_inventory_account({}, { locale: data.locale ?? getLocale() })),
          )
        : native.listOwn(accountId, data.cursor, signal, data.expected),
    ),
  );

/** History discovery is always an authenticated author action, even for a public release. */
export const listHostedBookHistory = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(hostedHistoryRequest, input))
  .handler(({ data }) =>
    admittedOwner(undefined, (native, _accountId, signal) => native.listHistory(data.catalogueId, data.cursor, signal)),
  );

/** Exact author-only page; authentication is required even when the selected release is public. */
export const readHostedOutlineWindow = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(hostedOutlineWindowRequest, input))
  .handler(({ data }) =>
    admittedOwner(undefined, (native, _accountId, signal) => native.readOutlineWindow(data, signal)),
  );

export const hostedOutlineWindowNative: HostedOutlineWindowNative = {
  async readOutlineWindow(data, signal) {
    try {
      return await readHostedOutlineWindow({ data, signal });
    } catch {
      return hostedFailure('unavailable', 'This exact outline page could not be read. Retry this page.');
    }
  },
};

export const writeHostedDraftPoint = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(hostedDraftPointRequest, input))
  .handler(({ data }) => admittedEdit(data, (native, signal) => native.writeDraftPoint(data, signal)));

export const readHostedMetadata = createServerFn({ method: 'GET' })
  .validator((input: unknown) => v.parse(hostedSelection, input))
  .handler(({ data }) => admittedOwner(undefined, (native, _accountId, signal) => native.readMetadata(data, signal)));

export const writeHostedPublicationPoint = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(hostedPublicationPointRequest, input))
  .handler(({ data }) => admittedEdit(data, (native, signal) => native.writePublicationPoint(data, signal)));

export const hostedPublicationPointNative: HostedPublicationPointNative & Pick<HostedBookNative, 'readOwn'> = {
  ...hostedOutlineWindowNative,
  readOwn: (...args) => hostedRootAppendNative.readOwn(...args),
  async readMetadata(data, signal) {
    try {
      return await readHostedMetadata({ data, signal });
    } catch {
      return hostedFailure('unavailable', 'This exact Book metadata could not be read. Retry reading.');
    }
  },
  async writePublicationPoint(data, signal, csrfToken) {
    try {
      return await writeHostedPublicationPoint({ data, signal, headers: { 'X-CSRF-Token': csrfToken! } });
    } catch {
      return hostedFailure('uncertain', 'The command result is unknown. Retry the same operation.');
    }
  },
};

export const appendHostedRootChapter = createServerFn({ method: 'POST' })
  .validator((input: unknown) => v.parse(hostedRootAppendRequest, input))
  .handler(({ data }) => admittedEdit(data, (native, signal) => native.appendRootChapter(data, signal)));

export const hostedRootAppendNative: HostedRootAppendNative &
  HostedOutlineWindowNative &
  Pick<HostedBookNative, 'readOwn'> = {
  ...hostedOutlineWindowNative,
  async readOwn(accountId, catalogueId, signal, expectedViewer) {
    try {
      return await readOwnedHostedBook({
        data: { accountId, catalogueId, expectedViewer, locale: getLocale() },
        signal,
      });
    } catch {
      return hostedFailure('unavailable', 'The current Book head could not be read. Retry the refresh.');
    }
  },
  async appendRootChapter(data, signal, csrfToken) {
    try {
      return await appendHostedRootChapter({ data, signal, headers: { 'X-CSRF-Token': csrfToken! } });
    } catch {
      return hostedFailure('uncertain', 'The command result is unknown. Retry the same operation.');
    }
  },
};

export const hostedDraftPointNative: HostedDraftPointNative &
  HostedOutlineWindowNative &
  Pick<HostedBookNative, 'readOwn'> = {
  ...hostedOutlineWindowNative,
  readOwn: (...args) => hostedRootAppendNative.readOwn(...args),
  async writeDraftPoint(data, signal, csrfToken) {
    try {
      return await writeHostedDraftPoint({ data, signal, headers: { 'X-CSRF-Token': csrfToken! } });
    } catch {
      return hostedFailure('uncertain', 'The command result is unknown. Retry the same operation.');
    }
  },
};

export const readOwnedHostedBook = createServerFn({ method: 'GET' })
  .validator((input: unknown) =>
    v.parse(
      v.strictObject({
        accountId: v.optional(hostedId),
        catalogueId: hostedId,
        expectedViewer: v.optional(hostedOwnerViewer),
        locale: uiLocale,
      }),
      input,
    ),
  )
  .handler(({ data }) =>
    admittedOwner(data.locale, (native, accountId, signal) =>
      data.accountId && data.accountId !== accountId
        ? Promise.resolve(hostedFailure('denied', m.studio_book_account({}, { locale: data.locale ?? getLocale() })))
        : native.readOwn(accountId, data.catalogueId, signal, data.expectedViewer),
    ),
  );

/** Browser callers receive admitted data only. Credentials remain inside the ordinary BFF session boundary. */
async function hostedBrowserPost<T>(
  locale: Locale,
  run: (headers: HeadersInit) => Promise<StudioResult<T>>,
): Promise<StudioResult<T>> {
  const csrfToken = sessionCsrfToken();
  if (!csrfToken) return hostedFailure('denied', m.studio_sign_in({}, { locale }));
  return run({ 'X-CSRF-Token': csrfToken });
}

export const hostedBookNative: HostedBookNative = {
  listHistory: (catalogueId, cursor, signal) => listHostedBookHistory({ data: { catalogueId, cursor }, signal }),
  read: (data, signal) => readHostedBook({ data: { ...data, locale: getLocale() }, signal }),
  listOwn: (accountId, cursor, signal, expected) =>
    listHostedBooks({ data: { accountId, cursor, expected, locale: getLocale() }, signal }),
  readOwn: (accountId, catalogueId, signal, expectedViewer) =>
    readOwnedHostedBook({ data: { accountId, catalogueId, expectedViewer, locale: getLocale() }, signal }),
  create: (body, idempotencyKey, signal) => {
    const locale = getLocale();
    return hostedBrowserPost(locale, (headers) =>
      createHostedBook({ data: { body, idempotencyKey, locale }, signal, headers }),
    );
  },
  bindLanguage: (catalogueId, occurrenceId, body, idempotencyKey, signal, expectedViewer) => {
    const locale = getLocale();
    if (!expectedViewer) return Promise.resolve(hostedFailure('denied', m.studio_visit_ended({}, { locale })));
    return hostedBrowserPost(locale, (headers) =>
      bindHostedChapterLanguage({
        data: { catalogueId, occurrenceId, body, idempotencyKey, expectedViewer, locale },
        signal,
        headers,
      }),
    );
  },
  revise: (catalogueId, body, idempotencyKey, signal, expectedViewer) => {
    const locale = getLocale();
    if (!expectedViewer) return Promise.resolve(hostedFailure('denied', m.studio_visit_ended({}, { locale })));
    return hostedBrowserPost(locale, (headers) =>
      reviseHostedBook({ data: { catalogueId, body, idempotencyKey, expectedViewer, locale }, signal, headers }),
    );
  },
  reviewGamebook: (catalogueId, body, signal, expectedViewer) => {
    const locale = getLocale();
    return hostedBrowserPost(locale, (headers) =>
      reviewHostedGamebook({ data: { catalogueId, body, expectedViewer, locale }, signal, headers }),
    );
  },
  publish: (catalogueId, body, idempotencyKey, signal, expectedViewer) => {
    const locale = getLocale();
    if (!expectedViewer) return Promise.resolve(hostedFailure('denied', m.studio_visit_ended({}, { locale })));
    return hostedBrowserPost(locale, (headers) =>
      publishHostedBook({ data: { catalogueId, body, idempotencyKey, expectedViewer, locale }, signal, headers }),
    );
  },
};

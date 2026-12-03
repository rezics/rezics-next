import type { Page, Response as BrowserResponse } from 'playwright';
import type { NativeKernelRequest, NativeWebStack } from './stack.ts';

type CollectionWindow = { collections?: { id?: string }[]; next?: string | null };
type ProfileRead = {
  code?: unknown;
  errors?: { pointer?: string; code?: string }[];
  account?: string;
  subject?: { id?: string } | string | null;
  accounts?: {
    id: string;
    handle?: string;
    publicViews?: { collections?: boolean; posts?: boolean };
    subject?: unknown;
  }[];
  views?: string[];
  reads?: Record<string, { status: number; body?: CollectionWindow | null }>;
} & CollectionWindow;

async function summarizeResponse(response: Response) {
  const body = ((await response.json().catch(() => null)) ?? {}) as ProfileRead;
  const code = typeof body.code === 'string' && /^[a-z][a-z0-9_]{0,95}$/u.test(body.code) ? body.code : null;
  return { status: response.status, code, body };
}

function summarizeWindow(body: CollectionWindow, collectionId: string) {
  const rows = Array.isArray(body.collections) ? body.collections : null;
  return {
    rowCount: rows?.length ?? null,
    includesExactRow: rows?.some(({ id }) => id === collectionId) === true,
    hasNext: typeof body.next === 'string' && body.next.length > 0,
  };
}

export async function observeNativeProfileEntry(
  stack: NativeWebStack,
  input: { accountId: string; handle: string; collectionId: string; pageSize: number },
) {
  const { accountId, handle, collectionId, pageSize } = input;
  const page = async (view?: 'collections') => {
    const { status, code, body } = await summarizeResponse(
      await stack.kernel('/v1/pages:read', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ target: { account: handle, ...(view ? { view } : {}) }, languages: ['en'] }),
      }),
    );
    return {
      status,
      code,
      readsIssue: body.errors?.find(({ pointer }) => pointer === '/reads')?.code ?? null,
      accountMatches: body.account === accountId,
      hasSubject: typeof body.subject === 'string',
      collectionsView: body.views?.includes('collections') ?? null,
      failedReadStatuses: Object.values(body.reads ?? {}).flatMap(({ status }) => (status >= 400 ? [status] : [])),
      collectionWindows: Object.values(body.reads ?? {}).flatMap((read) =>
        Array.isArray(read.body?.collections)
          ? [{ status: read.status, ...summarizeWindow(read.body, collectionId) }]
          : [],
      ),
    };
  };
  const [identity, window] = await Promise.all([
    stack.kernel(`/v1/accounts?handle=${encodeURIComponent(handle)}`).then(summarizeResponse),
    stack
      .kernel(`/v1/accounts/${encodeURIComponent(accountId)}/collections?view=BASIC&limit=${pageSize}`)
      .then(summarizeResponse),
  ]);
  const [overview, named] = await Promise.all([page(), page('collections')]);
  const account = identity.body.accounts?.find(
    (candidate) => candidate.id === accountId && candidate.handle === handle,
  );
  return {
    identity: {
      status: identity.status,
      code: identity.code,
      accountMatches: account !== undefined,
      collectionsPublic: account?.publicViews?.collections ?? null,
      postsPublic: account?.publicViews?.posts ?? null,
      hasSubject: Boolean(account?.subject),
    },
    window: { status: window.status, code: window.code, ...summarizeWindow(window.body, collectionId) },
    overview,
    named,
  };
}

export async function observeProfileSsr(response: BrowserResponse | null) {
  const html = await response?.text().catch(() => null);
  if (html == null) return null;
  const headings: string[] = [];
  const messages: string[] = [];
  const stateRoles: string[] = [];
  const routeStates: string[] = [];
  let collectionList = false;
  const collect = (values: string[]): Parameters<HTMLRewriter['on']>[1] => ({
    text(chunk) {
      const text = chunk.text.trim();
      if (text && values.length < 4) values.push(text.slice(0, 180));
    },
  });
  await new HTMLRewriter()
    .on('#main-content h1', collect(headings))
    .on('#main-content [data-slot="empty-description"]', collect(messages))
    .on('#main-content [data-slot="empty"][role]', {
      element(element) {
        if (stateRoles.length < 4) stateRoles.push(element.getAttribute('role') ?? '');
      },
    })
    .on('[data-route-state]', {
      element(element) {
        if (routeStates.length < 4) routeStates.push(element.getAttribute('data-route-state') ?? '');
      },
    })
    .on('#main-content [data-slot="account-collections"]', {
      element() {
        collectionList = true;
      },
    })
    .transform(new Response(html))
    .arrayBuffer();
  return { headings, messages, stateRoles, routeStates, collectionList };
}

export function observeHydratedProfile(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('#main-content');
    const visibleText = (selector: string) =>
      Array.from(main?.querySelectorAll<HTMLElement>(selector) ?? [])
        .filter((node) => node.checkVisibility({ visibilityProperty: true }))
        .slice(0, 4)
        .map((node) => node.innerText.trim().slice(0, 180));
    return {
      path: location.pathname + location.search + location.hash,
      hydrated: document.documentElement.hasAttribute('data-hydrated'),
      headings: visibleText('h1'),
      messages: visibleText('[role="alert"], [role="status"], [data-slot="empty-description"]'),
      stateRoles: Array.from(main?.querySelectorAll('[data-slot="empty"][role]') ?? [])
        .slice(0, 4)
        .map((node) => node.getAttribute('role')),
      routeStates: Array.from(document.querySelectorAll('[data-route-state]'))
        .slice(0, 4)
        .map((node) => node.getAttribute('data-route-state')),
      collectionList: Boolean(main?.querySelector('[data-slot="account-collections"]')),
    };
  });
}

export function profilePageRequests(requests: readonly NativeKernelRequest[]) {
  return requests
    .filter(
      ({ url, fixtureRequest }) => !fixtureRequest && (url === '/v1/pages:read' || url.startsWith('/v1/accounts?')),
    )
    .slice(0, 12)
    .map(({ method, url, responseStatus }) => ({ method, path: url.split('?')[0], status: responseStatus ?? null }));
}

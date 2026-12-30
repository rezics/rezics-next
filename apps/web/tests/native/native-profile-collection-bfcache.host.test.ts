import { expect } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import type { Page, Request } from 'playwright';
import localeConfig from '../../project.inlang/paraglide.config.ts';
import { SESSION_COOKIE } from '../../src/session/cookies.ts';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { nativeTest } from './lifecycle.ts';
import {
  createPublicCollection,
  hideOwnerActivity,
  nativeProfileName,
  readBackOwnerProfile,
  saveOwnerProfile,
  settledPage,
} from './native-agent-identity-fixture.ts';
import {
  installProfileCollectionProbe,
  observeProfileCollectionBack,
  observeProfileCollectionDocument,
} from './profile-collection-bfcache-probe.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const caseName = '18C Profile Collection BFCache withdrawal';
const evidencePath = resolve(
  import.meta.dir,
  '../../../../.temp/continuous-improvement/18c-profile-collection-withdrawal/bfcache-case.json',
);

type ProfileRead = {
  kind: 'document' | 'profile server function';
  path: string;
  status: number | null;
  noStore: boolean;
  state: 'pending' | 'finished' | 'failed';
};
type ReturnEvidence = Awaited<ReturnType<typeof observeProfileCollectionBack>> & { reads: ProfileRead[] };
type NoStoreResponses = { fetch: number; xhr: number };
type Admission = {
  document: 'overview' | 'named' | 'collection';
  compiledEntry: boolean;
  viteClientRequested: boolean;
  webSocketsSoFar: number;
  noStore: boolean;
  noStoreResponses?: NoStoreResponses;
  localeCookiePresent: boolean;
  persistentLocaleMatches: boolean;
  localeExpiryAdvanced: boolean;
  otherCookies: number;
};
type Evidence = {
  case: string;
  status: 'PASS' | 'FAIL' | 'INCONCLUSIVE';
  stage: string;
  browserVersion?: string;
  admissions: Admission[];
  nextPath?: string;
  ownerPublicationWithdrawn?: boolean;
  named?: ReturnEvidence;
  overview?: ReturnEvidence;
  directReopen?: { status: number | null; path: string };
};

function hasNoStore(header: string | undefined) {
  return header?.split(',').some((directive) => directive.trim().toLowerCase() === 'no-store') ?? false;
}

function missingPolicyControl(evidence: Evidence) {
  for (const document of ['overview', 'named', 'collection'] as const) {
    const admission = evidence.admissions.find((entry) => entry.document === document);
    if (!admission?.persistentLocaleMatches) return `${document} lacks the persistent locale for its address`;
    if (document !== 'overview' && !admission.localeExpiryAdvanced) return `${document} lacks locale renewal`;
    if (document === 'collection') continue;
    if (!admission.noStore) return `${document} lacks a no-store document`;
    const counts = admission.noStoreResponses;
    if (!counts || counts.fetch + counts.xhr === 0) return `${document} lacks a no-store server function response`;
    const refreshed = evidence[document]?.reads.some(
      (read) =>
        read.kind === 'profile server function' && read.state === 'finished' && read.status === 200 && read.noStore,
    );
    if (!refreshed) return `${document} lacks a completed no-store Profile read on return`;
  }
  return undefined;
}

function observeAdmissions(page: Page, admissions: Admission[]) {
  let webSocketsSoFar = 0;
  let viteClientRequested = false;
  let previousExpiry: number | undefined;
  let nextVisitAt = 0;
  // Associate each Fetch/XHR with its initiating Profile even when it finishes after departure.
  const requests = new WeakMap<Request, NoStoreResponses>();
  let tracking: { profile: URL; counts: NoStoreResponses } | undefined;
  page.on('websocket', () => webSocketsSoFar++);
  page.on('request', (request) => {
    if (
      tracking &&
      page.url() === tracking.profile.href &&
      (request.resourceType() === 'fetch' || request.resourceType() === 'xhr')
    ) {
      const url = new URL(request.url());
      if (url.origin === tracking.profile.origin && url.pathname.startsWith('/_serverFn/'))
        requests.set(request, tracking.counts);
    }
    if (request.resourceType() === 'script' && new URL(request.url()).pathname === '/@vite/client')
      viteClientRequested = true;
  });
  page.on('response', (response) => {
    const request = response.request();
    const counts = requests.get(request);
    const type = request.resourceType();
    if (counts && (type === 'fetch' || type === 'xhr') && hasNoStore(response.headers()['cache-control']))
      counts[type]++;
  });
  return async (document: Admission['document'], href: string) => {
    // A same-value Max-Age renewal can share the previous expiry at whole-second precision.
    const remaining = nextVisitAt - performance.now();
    if (remaining > 0) await Bun.sleep(Math.ceil(remaining));
    const address = new URL(href);
    tracking = document === 'collection' ? undefined : { profile: address, counts: { fetch: 0, xhr: 0 } };
    const response = await settledPage(page, href);
    expect(response?.status()).toBe(200);
    const compiledEntry = /<script\b[^>]*\ssrc="\/assets\/index-[\w-]+\.js"/u.test((await response?.text()) ?? '');
    const cookies = await page.context().cookies(href);
    const locale = cookies.find((cookie) => cookie.name === localeConfig.cookieName);
    admissions.push({
      document,
      compiledEntry,
      viteClientRequested,
      webSocketsSoFar,
      noStore: hasNoStore(response?.headers()['cache-control']),
      ...(tracking && { noStoreResponses: tracking.counts }),
      localeCookiePresent: !!locale,
      persistentLocaleMatches: !!locale && locale.expires > 0 && locale.value === address.pathname.split('/')[1],
      localeExpiryAdvanced: previousExpiry !== undefined && !!locale && locale.expires > previousExpiry,
      otherCookies: cookies.length - Number(!!locale),
    });
    previousExpiry = locale?.expires;
    nextVisitAt = performance.now() + 1_000;
    expect(compiledEntry, 'The document names the compiled hydration entry').toBe(true);
    expect(viteClientRequested, 'The observer must not load the Vite HMR client').toBe(false);
  };
}

function observeProfileReads(page: Page, profile: URL, handle: string) {
  const reads = new Map<Request, ProfileRead>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() !== 'GET' || url.origin !== profile.origin) return;
    const document =
      request.isNavigationRequest() &&
      [profile.pathname, profile.pathname + '/collections'].includes(url.pathname) &&
      request.frame() === page.mainFrame();
    const serverFunction = url.pathname.startsWith('/_serverFn/') && url.searchParams.get('payload')?.includes(handle);
    if (document || serverFunction)
      reads.set(request, {
        kind: document ? 'document' : 'profile server function',
        path: url.pathname,
        status: null,
        noStore: false,
        state: 'pending',
      });
  });
  page.on('response', (response) => {
    const read = reads.get(response.request());
    if (!read) return;
    read.status = response.status();
    read.noStore = hasNoStore(response.headers()['cache-control']);
  });
  page.on('requestfinished', (request) => {
    const read = reads.get(request);
    if (read) read.state = 'finished';
  });
  page.on('requestfailed', (request) => {
    const read = reads.get(request);
    if (read) read.state = 'failed';
  });
  return () => [...reads.values()].map((read) => ({ ...read }));
}

async function verifyPersistedWithdrawal(stack: NativeWebStack, auth: NativeAuthStack, evidence: Evidence) {
  evidence.stage = 'sign in and save the owner profile';
  const journey = await auth.signIn('alice', { returnTo: '/en/settings#profile', sessionOnly: true });
  const owner = journey.continueOnPage();
  owner.setDefaultTimeout(20_000);
  try {
    await saveOwnerProfile(owner, stack.web);
    await auth.settlePageApp();
    expect(auth.pageAppProcess()).toBeUndefined();

    evidence.stage = 'seed the public Collections';
    const { accountId } = await stack.authPersona('alice');
    const identity = await stack.kernel(`/v1/accounts?ids=${encodeURIComponent(accountId)}`);
    expect(identity.status).toBe(200);
    const { accounts } = (await identity.json()) as { accounts: { id: string; handle?: string }[] };
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.id).toBe(accountId);
    const handle = accounts[0]?.handle;
    if (!handle) throw new Error('The owner account has no public handle');
    const profile = new URL(`/en/@${encodeURIComponent(handle)}`, stack.web);
    const namedHref = profile.href + '/collections';

    // Fill the named view's 24-row window, then create the newest, exact row.
    for (let index = 0; index < 24; index++)
      await createPublicCollection(stack, `Native profile BFCache collection ${index}`);
    const title = 'Native public BFCache collection';
    const description = 'This Collection is still public after its Profile listing is withdrawn.';
    const collectionId = await createPublicCollection(stack, title, description);
    const collectionPath = `/en/collections/${encodeURIComponent(collectionId)}`;

    evidence.stage = 'admit two distinct anonymous Profile documents';
    const anonymous = await auth.newContext('anonymous');
    try {
      const browser = journey.context.browser();
      if (!browser) throw new Error('The owner needs a case-owned browser');
      evidence.browserVersion = browser.version();
      expect(anonymous.browser()).toBe(browser);
      expect(anonymous).not.toBe(journey.context);
      expect((await anonymous.cookies(stack.web)).some((cookie) => cookie.name === SESSION_COOKIE)).toBe(false);
      const observer = await anonymous.newPage();
      observer.setDefaultTimeout(20_000);
      await installProfileCollectionProbe(observer, {
        profileHref: profile.href,
        profileName: nativeProfileName,
        collectionPath,
        title,
        description,
      });
      const listed = observer.locator('[data-slot="account-collections"]');
      const row = listed.getByRole('link', { name: title, exact: true });
      const visit = observeAdmissions(observer, evidence.admissions);

      await visit('overview', profile.href);
      expect(observer.url()).toBe(profile.href);
      await observer.getByRole('heading', { level: 1, name: nativeProfileName, exact: true }).waitFor();
      await row.waitFor();
      expect(await row.getAttribute('href')).toBe(collectionPath);
      const overview = await observeProfileCollectionDocument(observer);
      if (!overview) throw new Error('The overview document has no observation token');
      expect(overview.settledOverview).toBe(true);
      expect(overview.surfaces.row.exposed).toBe(true);
      expect(overview.surfaces.description.exposed).toBe(true);

      await visit('named', namedHref);
      expect(observer.url()).toBe(namedHref);
      await observer
        .locator('[data-slot="view-heading"]')
        .getByRole('heading', { level: 1, name: 'Collections', exact: true })
        .waitFor();
      await row.waitFor();
      const next = listed.getByRole('link', { name: 'Next page', exact: true });
      await next.waitFor();
      const nextHref = await next.getAttribute('href');
      if (!nextHref) throw new Error('The admitted named window has no continuation link');
      const continuation = new URL(nextHref, namedHref);
      expect(continuation.origin + continuation.pathname).toBe(namedHref);
      expect(continuation.searchParams.get('cursor')).toBeTruthy();
      evidence.nextPath = continuation.pathname + continuation.search;
      const named = await observeProfileCollectionDocument(observer);
      if (!named) throw new Error('The named Collections document has no observation token');
      expect(named.token).not.toBe(overview.token);
      expect(named.surfaces.row.exposed).toBe(true);
      expect(named.surfaces.description.exposed).toBe(true);
      expect(named.surfaces.next.exposed).toBe(true);

      const href = await row.getAttribute('href');
      if (href !== collectionPath) throw new Error('The named view row does not link to the exact public Collection');
      const collectionHref = new URL(href, profile).href;
      const collectionHeading = observer.getByRole('heading', { level: 1, name: title, exact: true });
      await visit('collection', collectionHref);
      expect(observer.url()).toBe(collectionHref);
      await collectionHeading.waitFor();
      await observer.getByText(description, { exact: true }).waitFor();

      evidence.stage = 'withdraw the Profile listing and read the public projection';
      const hidden = ['Collections'] as const;
      await hideOwnerActivity(owner, stack.web, hidden);
      await readBackOwnerProfile(owner, stack.web, hidden);
      const publicProfile = await stack.kernel(`/v1/accounts?handle=${encodeURIComponent(handle)}`);
      expect(publicProfile.status).toBe(200);
      expect(await publicProfile.json()).toMatchObject({
        accounts: [{ id: accountId, publicViews: { collections: false } }],
      });
      evidence.ownerPublicationWithdrawn = true;
      await journey.context.close();
      expect(owner.isClosed()).toBe(true);

      await observer.bringToFront();
      const reads = observeProfileReads(observer, profile, handle);
      evidence.stage = 'observe Chromium Back to the named Collections document';
      const namedBack = await observeProfileCollectionBack(observer, named, () =>
        reads().some((read) => read.state === 'pending'),
      );
      evidence.named = { ...namedBack, reads: reads() };

      evidence.stage = 'observe Chromium Back to the Profile overview document';
      const mark = reads().length;
      const overviewBack = await observeProfileCollectionBack(observer, overview, () =>
        reads()
          .slice(mark)
          .some((read) => read.state === 'pending'),
      );
      evidence.overview = { ...overviewBack, reads: reads().slice(mark) };

      evidence.stage = 'directly reopen the same public Collection';
      const reopened = await settledPage(observer, collectionHref);
      evidence.directReopen = { status: reopened?.status() ?? null, path: new URL(observer.url()).pathname };
      expect(reopened?.status()).toBe(200);
      expect(observer.url()).toBe(collectionHref);
      await collectionHeading.waitFor();
      await observer.getByText(description, { exact: true }).waitFor();
      expect((await anonymous.cookies(stack.web)).some((cookie) => cookie.name === SESSION_COOKIE)).toBe(false);

      return [namedBack.verdict, overviewBack.verdict];
    } finally {
      await anonymous.close();
    }
  } finally {
    await journey.context.close();
  }
}

nativeTest(caseName, 660_000, async () => {
  const evidence: Evidence = { case: caseName, status: 'FAIL', stage: 'start the native Web fixture', admissions: [] };
  try {
    const stack = await startNativeWebStack({ bundledClient: true });
    try {
      evidence.stage = 'start the BFCache-enabled native Auth fixture';
      const auth = await startAuthStack(stack, { enableBackForwardCache: true });
      try {
        const results = await verifyPersistedWithdrawal(stack, auth, evidence);
        evidence.stage = 'assess the named Collections and overview restorations';
        if (results.includes('stale presentation'))
          throw new Error(
            'An original Profile document exposed withdrawn Collection data on a confirmed BFCache return',
          );
        if (results.some((verdict) => verdict !== 'clear')) {
          evidence.status = 'INCONCLUSIVE';
          throw new Error(
            'BFCache control missing: both original Profile documents require a confirmed rendered return',
          );
        }
        const missing = missingPolicyControl(evidence);
        if (missing) {
          evidence.status = 'INCONCLUSIVE';
          throw new Error(`BFCache control missing: ${missing}`);
        }
      } finally {
        await auth.stop();
      }
    } finally {
      await stack.stop();
    }
    evidence.stage = 'complete';
    evidence.status = 'PASS';
  } finally {
    await mkdir(dirname(evidencePath), { recursive: true, mode: 0o700 });
    await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, { mode: 0o600 });
  }
});

import { expect } from 'bun:test';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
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
  observeHydratedProfile,
  observeNativeProfileEntry,
  observeProfileSsr,
  profilePageRequests,
} from './profile-collection-entry-evidence.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const caseName = '18C Profile Collection withdrawal';
const evidencePath = resolve(
  import.meta.dir,
  '../../../../.temp/continuous-improvement/18c-profile-collection-withdrawal/native-case.json',
);

type Evidence = {
  case: string;
  status: 'PASS' | 'FAIL';
  stage: string;
  authPageAppRetired?: boolean;
  sharedBrowser?: boolean;
  separateAnonymousContext?: boolean;
  ownerClosedBeforeBack?: boolean;
  nativeEntry?: Awaited<ReturnType<typeof observeNativeProfileEntry>>;
  namedView?: {
    path: string;
    status: number | null;
    ssr?: Awaited<ReturnType<typeof observeProfileSsr>>;
    hydrated?: Awaited<ReturnType<typeof observeHydratedProfile>>;
    reads?: ReturnType<typeof profilePageRequests>;
  };
  admittedCursor?: string;
  publicCollection?: { path: string; status: number | null };
  back?: { path: string; collectionInDocument: boolean };
  oldCursor?: { returnedPath: string; status: number | null; kernelStatus: number };
  directReopen?: { path: string; status: number | null };
  browserMemory?: ReturnType<NativeAuthStack['browserMemoryObservation']>;
};

function pathOf(href: string) {
  const { pathname, search, hash } = new URL(href);
  return pathname + search + hash;
}

async function verifyWithdrawal(stack: NativeWebStack, auth: NativeAuthStack, evidence: Evidence) {
  evidence.stage = 'sign in the owner';
  const journey = await auth.signIn('alice', { returnTo: '/en/settings#profile', sessionOnly: true });
  const owner = journey.continueOnPage();
  owner.setDefaultTimeout(20_000);
  try {
    evidence.stage = 'edit the owner profile';
    await saveOwnerProfile(owner, stack.web);
    evidence.stage = 'retire the Auth page app';
    await auth.settlePageApp();
    evidence.authPageAppRetired = auth.pageAppProcess() === undefined;
    expect(evidence.authPageAppRetired).toBe(true);

    evidence.stage = 'seed the public Collections and read the owner identity';
    const { accountId } = await stack.authPersona('alice');
    const identity = await stack.kernel(`/v1/accounts?ids=${encodeURIComponent(accountId)}`);
    expect(identity.status).toBe(200);
    const { accounts } = (await identity.json()) as { accounts: { id: string; handle?: string }[] };
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.id).toBe(accountId);
    const handle = accounts[0]?.handle;
    if (!handle) throw new Error('The owner account has no public handle');
    const profileHref = `${stack.web}/en/@${encodeURIComponent(handle)}`;

    // The named Profile Collections view shows 24 rows before its native continuation.
    const pageSize = 24;
    const oldestTitle = 'Native profile cursor collection';
    await createPublicCollection(stack, oldestTitle);
    for (let index = 1; index < pageSize; index++)
      await createPublicCollection(stack, `Native profile page collection ${index}`);
    const collectionTitle = 'Native public collection';
    const description = 'This public Collection can be read at its own address.';
    const collectionId = await createPublicCollection(stack, collectionTitle, description);
    const collectionPath = `/en/collections/${encodeURIComponent(collectionId)}`;

    evidence.stage = 'observe the initial anonymous native Profile and Collection projections';
    evidence.nativeEntry = await observeNativeProfileEntry(stack, { accountId, handle, collectionId, pageSize });

    evidence.stage = 'open the named Profile Collections view in an independent anonymous context';
    const anonymous = await auth.newContext('anonymous');
    try {
      const browser = journey.context.browser();
      evidence.sharedBrowser = browser !== null && anonymous.browser() === browser;
      evidence.separateAnonymousContext = anonymous !== journey.context;
      expect(evidence.sharedBrowser).toBe(true);
      expect(evidence.separateAnonymousContext).toBe(true);
      expect((await anonymous.cookies(stack.web)).some((cookie) => cookie.name === SESSION_COOKIE)).toBe(false);
      const observer = await anonymous.newPage();
      const profileHeading = observer.getByRole('heading', { level: 1, name: nativeProfileName, exact: true });
      const listed = observer.locator('[data-slot="account-collections"]');
      const collectionHeading = observer.getByRole('heading', { level: 1, name: collectionTitle, exact: true });

      const namedView = `${profileHref}/collections`;
      const beforeNamedView = (await stack.sampleKernelRequests()).length;
      const namedResponse = await observer.goto(namedView, { waitUntil: 'domcontentloaded' });
      evidence.namedView = { path: pathOf(observer.url()), status: namedResponse?.status() ?? null };
      try {
        evidence.namedView.ssr = await observeProfileSsr(namedResponse);
        await observer.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
        expect(evidence.nativeEntry.identity).toMatchObject({
          status: 200,
          accountMatches: true,
          collectionsPublic: true,
        });
        expect(evidence.nativeEntry.window).toMatchObject({
          status: 200,
          includesExactRow: true,
          hasNext: true,
        });
        expect(evidence.namedView.status).toBe(200);
        expect(observer.url()).toBe(namedView);
        const viewHeading = observer.locator('[data-slot="view-heading"]');
        await viewHeading.getByRole('heading', { level: 1, name: 'Collections', exact: true }).waitFor();
        const profileLink = viewHeading.getByRole('link', { name: nativeProfileName, exact: true });
        expect(await profileLink.getAttribute('href')).toBe(pathOf(profileHref));
      } finally {
        evidence.namedView.hydrated = await observeHydratedProfile(observer);
        evidence.namedView.reads = profilePageRequests((await stack.sampleKernelRequests()).slice(beforeNamedView));
      }

      evidence.stage = 'open the admitted continuation in the same anonymous context';
      const next = listed.getByRole('link', { name: 'Next page', exact: true });
      const nextHref = await next.getAttribute('href');
      if (!nextHref) throw new Error('The admitted Profile Collections window has no continuation link');
      const cursorHref = new URL(nextHref, observer.url());
      const cursor = cursorHref.searchParams.get('cursor');
      if (!cursor) throw new Error('The Profile Collections continuation has no native cursor');
      expect(cursorHref.pathname).toBe(new URL(namedView).pathname);
      await next.click();
      await observer.waitForURL(cursorHref.href);
      await listed.getByRole('link', { name: oldestTitle, exact: true }).waitFor();
      evidence.admittedCursor = pathOf(cursorHref.href);

      evidence.stage = 'open the public Collection from the original Profile';
      expect((await settledPage(observer, profileHref))?.status()).toBe(200);
      await profileHeading.waitFor();
      const publicLink = listed.getByRole('link', { name: collectionTitle, exact: true });
      const exposedLink = await publicLink.getAttribute('href');
      expect(exposedLink).toBe(collectionPath);
      const collectionHref = new URL(collectionPath, observer.url()).href;
      const [open] = await Promise.all([
        observer.waitForResponse(
          (response) => response.url() === collectionHref && response.request().isNavigationRequest(),
        ),
        publicLink.click(),
      ]);
      await observer.waitForURL(collectionHref);
      await collectionHeading.waitFor();
      await observer.getByText(description, { exact: true }).waitFor();
      evidence.publicCollection = { path: pathOf(observer.url()), status: open.status() };
      expect(open.status()).toBe(200);
      expect((await anonymous.cookies(stack.web)).some((cookie) => cookie.name === SESSION_COOKIE)).toBe(false);

      evidence.stage = 'save and read back the owner activity choices';
      const hidden = ['Collections'] as const;
      await hideOwnerActivity(owner, stack.web, hidden, async () => {
        const profile = await stack.kernel(`/v1/accounts?handle=${encodeURIComponent(handle)}`);
        expect(profile.status).toBe(200);
        expect(await profile.json()).toMatchObject({
          accounts: [{ id: accountId, publicViews: { posts: true, collections: true } }],
        });
      });
      await readBackOwnerProfile(owner, stack.web, hidden);
      await journey.context.close();
      evidence.ownerClosedBeforeBack = owner.isClosed();
      expect(evidence.ownerClosedBeforeBack).toBe(true);

      evidence.stage = 'go Back to the original Profile without reloading it';
      await observer.goBack({ waitUntil: 'domcontentloaded' });
      const returned = await observer.content();
      evidence.back = {
        path: pathOf(observer.url()),
        collectionInDocument: returned.includes(collectionId) || returned.includes(collectionTitle),
      };
      expect(observer.url()).toBe(profileHref);
      expect(evidence.back.collectionInDocument).toBe(false);
      await profileHeading.waitFor();
      expect(await listed.count()).toBe(0);

      evidence.stage = 'reopen the exact old cursor';
      const oldView = await settledPage(observer, cursorHref.href);
      const query = new URLSearchParams({ cursor, limit: String(pageSize) });
      const nativeCursor = await stack.kernel(`/v1/accounts/${encodeURIComponent(accountId)}/collections?${query}`);
      evidence.oldCursor = {
        returnedPath: pathOf(observer.url()),
        status: oldView?.status() ?? null,
        kernelStatus: nativeCursor.status,
      };
      expect(oldView?.status()).toBe(200);
      expect(observer.url()).toBe(profileHref + '?viewUnavailable=1');
      await profileHeading.waitFor();
      expect(await listed.count()).toBe(0);
      expect(await observer.content()).not.toContain(oldestTitle);
      expect(nativeCursor.status).toBe(200);
      expect(await nativeCursor.json()).toEqual({ collections: [], next: null });

      evidence.stage = 'reopen the same direct public Collection link';
      const reopened = await settledPage(observer, collectionHref);
      evidence.directReopen = { path: pathOf(observer.url()), status: reopened?.status() ?? null };
      expect(observer.url()).toBe(collectionHref);
      expect(reopened?.status()).toBe(200);
      await collectionHeading.waitFor();
      await observer.getByText(description, { exact: true }).waitFor();
    } finally {
      await anonymous.close();
    }
  } finally {
    await journey.context.close();
  }
}

nativeTest(caseName, 660_000, async () => {
  const evidence: Evidence = { case: caseName, status: 'FAIL', stage: 'start the native Web stack' };
  try {
    const stack = await startNativeWebStack();
    try {
      evidence.stage = 'start the native Auth fixture';
      const auth = await startAuthStack(stack);
      try {
        await verifyWithdrawal(stack, auth, evidence);
        evidence.stage = 'close the native fixture';
      } finally {
        evidence.browserMemory = auth.browserMemoryObservation();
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

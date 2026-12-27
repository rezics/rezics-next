import { expect } from 'bun:test';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { readLibraryNavigationEverythingMembers } from './library-everything-members-evidence.ts';
import {
  createLibraryEntry,
  createLibraryNavigationFixture,
  prepareLibraryNavigationDirectory,
  readLibraryNavigationOwnerCollections,
} from './library-navigation-fixture.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const lifecycle = new NativeTestLifecycle('native Library navigation');
let stack: NativeWebStack;
let auth: NativeAuthStack;

nativeBeforeAll(lifecycle, 300_000, async () => {
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack);
});
nativeAfterAll(lifecycle, 180_000);

async function followCollectionsAndReturnToShelf(signal: AbortSignal) {
  const native = stack;
  const authStack = auth;
  const fixture = await createLibraryNavigationFixture(native);
  await prepareLibraryNavigationDirectory(native, fixture.reader, 'bob', signal);
  const journey = await authStack.signIn('bob');
  const page = journey.context.pages().at(-1)!;
  await page.goto(`${native.web}/en/library`, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor();
  await page.getByRole('link', { name: 'All Collections', exact: true }).waitFor();

  const ownerCollections = await readLibraryNavigationOwnerCollections(native, fixture.reader, 'bob');
  const body = (await ownerCollections.json()) as {
    collections: { id: string; title: string; builtinKind?: string }[];
  };
  const builtin = body.collections.find((item) => item.builtinKind === 'everything');
  expect(builtin, 'the activated native Collection read must return a real Everything record').toBeDefined();

  const { response: members } = await readLibraryNavigationEverythingMembers(native, {
    owner: fixture.reader,
    collectionId: builtin!.id,
    subjectId: fixture.memberSubject.id,
    view: 'FULL',
    signal,
  });
  expect(members.status, 'the prepared Everything Source serves the unfiltered owner page').toBe(200);
  expect(members.headers.get('content-type')).toContain('application/json');
  expect(members.headers.get('cache-control')).toContain('private');
  expect(members.headers.get('cache-control')).toContain('no-store');
  const dynamicMembers = (await members.json()) as {
    members: { kind: string; subjectId: string; subject?: { label?: string } | null }[];
    next: string | null;
  };
  expect(dynamicMembers.members).toContainEqual(
    expect.objectContaining({ kind: 'dynamic', subjectId: fixture.memberSubject.id }),
  );
  expect(dynamicMembers.members.find((member) => member.subjectId === fixture.memberSubject.id)?.subject?.label).toBe(
    'Native library member',
  );
  const dynamicText = JSON.stringify(dynamicMembers);
  expect(dynamicText).not.toMatch(/"(?:state|profileId|predicate|releaseDigest)"/);

  const curatedLink = page.getByRole('link', { name: 'Native navigation list', exact: true });
  await curatedLink.waitFor();
  const curatedHref = await curatedLink.getAttribute('href');
  expect(curatedHref).toBe(`/en/collections/${fixture.collection.id}`);
  const builtinLink = page.getByRole('link', { name: builtin!.title ?? 'Everything', exact: true });
  await builtinLink.waitFor();
  const builtinHref = await builtinLink.getAttribute('href');
  expect(builtinHref).toBe(`/en/collections/${builtin!.id}`);

  await curatedLink.click();
  const followCurated = page.getByRole('button', { name: 'Follow privately', exact: true });
  await followCurated.waitFor();
  await followCurated.click();
  await page.getByText('Following', { exact: true }).waitFor();

  await page.goto(`${native.web}/en/library`, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor();
  await page.getByRole('link', { name: builtin!.title ?? 'Everything', exact: true }).click();
  expect(new URL(page.url()).pathname).toBe(builtinHref);
  const followBuiltin = page.getByRole('button', { name: 'Follow privately', exact: true });
  await followBuiltin.waitFor();
  await followBuiltin.click();
  await page.getByText('Following', { exact: true }).waitFor();

  for (const href of [curatedHref!, builtinHref!]) {
    await page.goto(new URL(href, native.web).href, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('html[data-hydrated]').waitFor();
    expect(new URL(page.url()).pathname).toBe(href);
    await page.getByRole('main').waitFor();
  }

  const calls = native.kernelRequests();
  expect(calls.some(({ url, method }) => method === 'GET' && url.startsWith('/v1/libraryPins?limit=8'))).toBe(true);
  expect(calls.filter(({ url }) => url.startsWith('/v1/collections?curatorAccountId=')).length).toBeGreaterThan(0);
  expect(calls.filter(({ url, method }) => method === 'PUT' && url.startsWith('/v1/follows/'))).toHaveLength(2);

  const openedProgress = await native.kernel(
    '/v1/platform/exposure/reading_progress:open',
    { method: 'POST', headers: { 'idempotency-key': JSON.stringify(crypto.randomUUID()) } },
    'governor',
  );
  expect(openedProgress.status).toBe(200);
  const subjectId = fixture.memberSubject.id;
  const entryPath = `/v1/libraryEntries/${encodeURIComponent(subjectId)}`;
  const entry = await native.kernel(entryPath, {}, 'bob');
  expect(entry.status).toBe(200);
  const { libraryEntry } = (await entry.json()) as {
    libraryEntry: { subjectId: string; state: string; revision: number };
  };
  expect(libraryEntry.subjectId).toBe(subjectId);

  const initialShelf = new URLSearchParams({ orderBy: 'lastActivity', state: libraryEntry.state });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${native.web}/en/library?${initialShelf}`, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor();
  const view = page.getByRole('button', { name: 'View options', exact: true });
  await view.click();
  const list = page
    .getByRole('group', { name: 'Layout', exact: true })
    .getByRole('button', { name: 'List', exact: true });
  await list.click();
  await page.waitForURL((url) => url.searchParams.get('layout') === 'list');
  await page.keyboard.press('Escape');
  const sort = page.getByRole('button', { name: /^Sort by / });
  await sort.click();
  await page.getByRole('radio', { name: 'Date added', exact: true }).click();
  const isSavedShelf = (url: URL) =>
    url.pathname === '/en/library' &&
    url.searchParams.get('layout') === 'list' &&
    url.searchParams.get('orderBy') === 'createdAt' &&
    url.searchParams.get('direction') === 'desc' &&
    url.searchParams.get('state') === libraryEntry.state;
  await page.waitForURL(isSavedShelf);

  const title = 'Native library member';
  const { subjectHref } = await import('../../src/subject/subject-href.ts');
  const subjectPath = subjectHref({ id: subjectId, label: title }, 'en').href;
  const shelfRow = page
    .getByRole('link', { name: title, exact: true })
    .and(page.locator(`a[href="${subjectPath}?open=read"]`));
  await shelfRow.click();
  await page.waitForURL((url) => url.pathname === subjectPath);
  await page.getByRole('heading', { name: title, exact: true }).waitFor();
  await page.goBack({ waitUntil: 'domcontentloaded' });
  await page.waitForURL(isSavedShelf);
  await shelfRow.waitFor({ state: 'visible' });
  expect(await view.getAttribute('data-shelf-view')).toBe('list');
  expect(await sort.getAttribute('aria-label')).toBe('Sort by Date added Newest first');
  const listTarget = await view.boundingBox();
  expect(listTarget && Math.min(listTarget.height, listTarget.width)).toBeGreaterThanOrEqual(44);
  const returnedEntry = await native.kernel(entryPath, {}, 'bob');
  expect(returnedEntry.status).toBe(200);
  expect(await returnedEntry.json()).toMatchObject({ libraryEntry });
}

async function checkDynamicCollectionStates() {
  const native = stack;
  const owner = await native.authPersona('alice');
  const visitor = await native.authPersona('bob');
  const privateMember = await createLibraryEntry(native, 'bob', visitor.authorization);
  const collections = await native.kernel(
    `/v1/collections?curatorAccountId=${owner.accountId}&limit=100`,
    { headers: { authorization: owner.authorization } },
    'alice',
  );
  expect(collections.status).toBe(200);
  const rows = (await collections.json()) as {
    collections: { id: string; builtinKind?: string; title?: string | null }[];
  };
  const everything = rows.collections.find((item) => item.builtinKind === 'everything');
  expect(everything, 'a missing built-in runtime is not an Everything response').toBeDefined();
  const members = await native.kernel(
    `/v1/collections/${everything!.id}/members?limit=20`,
    {
      headers: { authorization: owner.authorization },
    },
    'alice',
  );
  let emptyResponse = members;
  if (emptyResponse.status === 202) {
    expect(emptyResponse.headers.get('cache-control')).toContain('no-store');
    expect(await emptyResponse.json()).toEqual({ preparing: true });
    const retryAfter = Number(emptyResponse.headers.get('retry-after'));
    expect(Number.isFinite(retryAfter) && retryAfter > 0).toBe(true);
    const readyBy = Date.now() + 60_000;
    while (Date.now() < readyBy) {
      await Bun.sleep(Math.max(1, retryAfter * 1000));
      emptyResponse = await native.kernel(
        `/v1/collections/${everything!.id}/members?limit=20`,
        {
          headers: { authorization: owner.authorization },
        },
        'alice',
      );
      if (emptyResponse.status !== 202) break;
      expect(await emptyResponse.json()).toEqual({ preparing: true });
    }
  }
  expect(emptyResponse.status).toBe(200);
  const empty = (await emptyResponse.json()) as { members: unknown[]; next: string | null };
  expect(empty).toEqual({ members: [], next: null });

  const denied = await native.kernel(
    `/v1/collections/${everything!.id}/members?limit=20`,
    {
      headers: { authorization: visitor.authorization },
    },
    'bob',
  );
  expect(denied.status).toBe(404);
  const deniedText = await denied.text();
  expect(deniedText).not.toContain(everything!.id);
  expect(deniedText.toLowerCase()).not.toContain('private');
  expect(deniedText).not.toContain(privateMember.id);
  expect(deniedText).not.toContain('Native library member');
}

nativeTest(
  'Library follows a curated and real built-in Collection, and reloads the exact emitted destinations',
  300_000,
  followCollectionsAndReturnToShelf,
  lifecycle,
);
nativeTest(
  'native dynamic Collection pages preserve preparing, empty and denied states without leaking private facts',
  300_000,
  checkDynamicCollectionStates,
  lifecycle,
);

import { expect } from 'bun:test';
import type { BrowserContext, Page } from 'playwright';
import { UI_LOCALES } from '@rezics/composition';
import { slug } from '@rezics/definitions/slug';
import type { ZoneTakedownInput } from '../../../../services/kernel/src/zones/contract.ts';
import { m } from '../../src/paraglide/messages.js';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { NativeTestLifecycle, nativeAfterAll, nativeBeforeAll, nativeTest } from './lifecycle.ts';
import {
  createNativeStaticZoneGrowthResources,
  createNativeStaticZonesFixture,
  zoneDisclosurePointers,
} from './native-static-zones-fixture.ts';
import type { NativeWebStack } from './stack.ts';
import { startNativeWebStack } from './stack.ts';

const titles: Record<(typeof UI_LOCALES)[number], string> = {
  en: 'Field Notes',
  'zh-Hant': '田野筆記',
  'zh-Hans': '田野札记',
  ja: 'フィールドノート',
  ko: '현장 노트',
  de: 'Feldnotizen',
  fr: 'Notes de terrain',
  es: 'Notas de campo',
};
const subjectLabels: Record<(typeof UI_LOCALES)[number], string> = {
  en: 'Static link subject',
  'zh-Hant': '靜態連結主題',
  'zh-Hans': '静态链接主题',
  ja: '静的リンク対象',
  ko: '정적 링크 주제',
  de: 'Statisches Linkthema',
  fr: 'Sujet du lien statique',
  es: 'Enlace estático',
};
const copy: Record<(typeof UI_LOCALES)[number], string> = {
  en: 'A public page from the native Zone configuration.',
  'zh-Hant': '原生區域頁面內容。',
  'zh-Hans': '原生区域页面内容。',
  ja: 'ネイティブなゾーンページです。',
  ko: '네이티브 구역 페이지입니다.',
  de: 'Eine native Zone-Seite.',
  fr: 'Une page Zone native.',
  es: 'Una página Zone nativa.',
};

// The hooks own Web and Auth. Case deadlines close their browser contexts without retiring the shared fixture.
const lifecycle = new NativeTestLifecycle('native static Zones suite');
let stack: NativeWebStack;
let auth: NativeAuthStack;
let fixture: Awaited<ReturnType<typeof createNativeStaticZonesFixture>>;

nativeBeforeAll(lifecycle, 360_000, async () => {
  stack = await startNativeWebStack();
  auth = await startAuthStack(stack);
  fixture = await createNativeStaticZonesFixture(stack);
});
nativeAfterAll(lifecycle, 180_000);

async function browserPage(context: BrowserContext, path: string, viewport: { width: number; height: number }) {
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  await page.setViewportSize(viewport);
  const response = await page.goto(`${stack.web}${path}`, { waitUntil: 'domcontentloaded' });
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
  return { page, response };
}

async function expectStaticZoneControls(page: Page, locale: (typeof UI_LOCALES)[number], zoneName: string) {
  const sourceOperations = page.getByRole('button', { name: /mount|scope|save|prepare|union|direct|edit/i });
  const scopeResetName = m.header_search_remove_scope({ scope: zoneName }, { locale });
  const offered = await sourceOperations.evaluateAll(
    (buttons, resetName) =>
      buttons
        .filter(
          (button) => !button.closest('[data-shell-header-search]') || button.getAttribute('aria-label') !== resetName,
        )
        .map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim()),
    scopeResetName,
  );
  expect(await page.getByRole('searchbox').count()).toBe(0);
  expect(offered).toEqual([]);
}

function canonicalPath(page: Page) {
  const href = page.locator('link[rel="canonical"]').getAttribute('href');
  return href.then((value) => new URL(value!, stack.web).pathname);
}

async function pageProblem(response: Response) {
  return (await response.json()) as { code?: string; request_id?: string };
}

function commandHeaders(): HeadersInit {
  return { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) };
}

nativeTest(
  'anonymous readers use native static Zone pages, actual subject links, and localized canonical paths',
  120_000,
  async (signal) => {
    const started = stack.kernelRequests().length;
    for (const locale of UI_LOCALES) {
      signal.throwIfAborted();
      const response = await stack.request(`${stack.web}/${locale}/zones/${fixture.publicZoneId}`);
      expect(response.status, `${locale} home`).toBe(200);
      const html = await response.text();
      expect(html).toContain('data-zone-shell');
      expect(html).toContain('data-zone-page');
      expect(html).toContain(titles[locale]);
      expect(html).toContain(copy[locale]);
      expect(html).toContain(subjectLabels[locale]);
      expect(html).toContain(`/${locale}/subjects/${fixture.subjectId}/`);
      expect(html).toContain(`/${locale}/zones/${fixture.publicZoneId}/guide`);
      expect(html).not.toContain('zone_sources');
      expect(html).not.toContain('Saved scope');
      expect(html).not.toContain('Mount collection');
    }

    const metadata = await stack.kernel(`/v1/zones/${fixture.publicZoneId}`, { signal });
    expect(metadata.status).toBe(200);
    const publicZone = (await metadata.json()) as { zone: Record<string, unknown> };
    expect(publicZone.zone).not.toHaveProperty('ownerId');
    expect(publicZone.zone).not.toHaveProperty('mounts');
    expect(publicZone.zone).not.toHaveProperty('configuration');

    const anonymous = await auth.newContext('anonymous');
    const phoneHomePath = `/zh-Hans/zones/${fixture.publicZoneId}`;
    const { page: phone, response: phoneResponse } = await browserPage(anonymous, phoneHomePath, {
      width: 390,
      height: 844,
    });
    expect(phoneResponse?.status()).toBe(200);
    await phone.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    const phoneTitle = phone.getByRole('heading', { level: 1, name: titles['zh-Hans'] });
    await phoneTitle.waitFor();
    await phone.getByRole('navigation', { name: m.zone_navigation({}, { locale: 'zh-Hans' }), exact: true }).waitFor();
    await phone.getByText(copy['zh-Hans']).waitFor();
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);
    await expectStaticZoneControls(phone, 'zh-Hans', titles['zh-Hans']);
    expect(await phone.getByText(/no subjects|0 subjects|all results|complete results|empty results/i).count()).toBe(0);
    expect(await canonicalPath(phone)).toBe(phoneHomePath);

    const subjectLink = phone.getByRole('link', { name: subjectLabels['zh-Hans'], exact: true });
    await subjectLink.focus();
    expect(await subjectLink.evaluate((node) => node === document.activeElement)).toBe(true);
    await phone.keyboard.press('Enter');
    await phone.waitForURL((url) => url.pathname.startsWith(`/zh-Hans/subjects/${fixture.subjectId}/`));
    await phone.getByRole('heading', { name: subjectLabels['zh-Hans'], exact: true }).first().waitFor();
    const localizedSubjectSlug = encodeURIComponent(slug(subjectLabels['zh-Hans']));
    expect(await canonicalPath(phone)).toBe(`/zh-Hans/subjects/${fixture.subjectId}/${localizedSubjectSlug}`);
    await phone.goBack();
    await phone.waitForURL(new URL(phoneHomePath, stack.web).href);
    await phoneTitle.waitFor();
    expect(await canonicalPath(phone)).toBe(phoneHomePath);

    const { page: desktop } = await browserPage(anonymous, `/en/zones/${fixture.publicZoneId}`, {
      width: 1280,
      height: 860,
    });
    await desktop.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    const zoneNavigation = desktop.getByRole('navigation', {
      name: m.zone_navigation({}, { locale: 'en' }),
      exact: true,
    });
    const guideLink = zoneNavigation.getByRole('link', { name: 'Guide', exact: true });
    const guidePath = `/en/zones/${fixture.publicZoneId}/guide`;
    expect(await guideLink.getAttribute('href')).toBe(guidePath);
    await guideLink.focus();
    expect(await guideLink.evaluate((node) => node === document.activeElement)).toBe(true);
    await desktop.keyboard.press('Enter');
    await desktop.waitForURL(new URL(guidePath, stack.web).href);
    await desktop.getByRole('heading', { level: 1, name: 'Guide' }).waitFor();
    await desktop.getByText('A second declared static page.').waitFor();
    expect(await canonicalPath(desktop)).toBe(guidePath);

    const nativeReads = stack.kernelRequests().slice(started);
    expect(nativeReads.some(({ url }) => url.includes(`/v1/zones/${fixture.publicZoneId}:readPage`))).toBe(true);
    expect(
      nativeReads.filter(({ url }) =>
        /\/v1\/zones\/[^/?]+\/(?:subjects|collections)|\/v1\/(?:subjects:search|search)|\/v1\/zones\/[^/?]+:prepare/.test(
          url,
        ),
      ),
    ).toEqual([]);
    expect(nativeReads.every(({ failure }) => failure === undefined)).toBe(true);
  },
);

nativeTest(
  'private and missing Zones are unknown-equivalent, while their native owner sees only the static page',
  240_000,
  async (signal) => {
    const privateRead = await stack.kernel(`/v1/zones/${fixture.privateZoneId}:readPage`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: { route: '' }, languages: ['en'] }),
    });
    const missingId = '00000000-0000-4000-8000-000000000000';
    const missingRead = await stack.kernel(`/v1/zones/${missingId}:readPage`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: { route: '' }, languages: ['en'] }),
    });
    expect(privateRead.status).toBe(404);
    expect(missingRead.status).toBe(404);
    const [privateProblem, missingProblem] = await Promise.all([pageProblem(privateRead), pageProblem(missingRead)]);
    expect(privateProblem.code).toBe('not_found');
    expect(missingProblem.code).toBe('not_found');
    expect(privateProblem.request_id).not.toBe(missingProblem.request_id);

    const anonymous = await auth.newContext('anonymous');
    const unknown = await browserPage(anonymous, `/en/zones/${missingId}`, { width: 1280, height: 860 });
    const hidden = await browserPage(anonymous, `/en/zones/${fixture.privateZoneId}`, { width: 1280, height: 860 });
    for (const { page, response } of [unknown, hidden]) {
      expect(response?.status()).toBe(404);
      expect(response?.headers()['cache-control']).toContain('no-store');
      expect(await response?.text()).not.toContain(fixture.privateSentinel);
      await page.getByRole('heading', { name: m.not_found_heading({}, { locale: 'en' }), exact: true }).waitFor();
      expect(await page.locator('[data-zone-shell]').count()).toBe(0);
      expect(await page.locator('head link[rel="canonical"]').count()).toBe(0);
      await page.locator('head meta[name="robots"][content="noindex"]').waitFor({ state: 'attached' });
    }
    const missingText = await unknown.page.locator('main').innerText();
    const hiddenText = await hidden.page.locator('main').innerText();
    expect(hiddenText).toBe(missingText);
    expect(hiddenText).not.toContain(fixture.privateSentinel);

    const alice = await auth.signIn('alice', { context: await auth.newContext('alice') });
    const ownerPage = alice.context.pages().at(-1)!;
    const ownerResponse = await ownerPage.goto(`${stack.web}/en/zones/${fixture.privateZoneId}`, {
      waitUntil: 'domcontentloaded',
    });
    expect(ownerResponse?.status()).toBe(404);
    expect(await ownerResponse?.text()).not.toContain(fixture.privateSentinel);
    await ownerPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    await ownerPage.getByText(fixture.privateSentinel, { exact: true }).waitFor();
    await expectStaticZoneControls(ownerPage, 'en', 'Private Notes');
    expect((await alice.requestHeaders()).every((headers) => !headers.has('authorization'))).toBe(true);

    const bob = await auth.signIn('bob', { context: await auth.newContext('bob') });
    const bobPage = bob.context.pages().at(-1)!;
    const bobResponse = await bobPage.goto(`${stack.web}/en/zones/${fixture.privateZoneId}`, {
      waitUntil: 'domcontentloaded',
    });
    expect(bobResponse?.status()).toBe(404);
    await bobPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    const otherReaderText = await bobPage.locator('main').innerText();
    expect(otherReaderText).toBe(missingText);
    expect(otherReaderText).not.toContain(fixture.privateSentinel);
  },
);

nativeTest(
  'static Zone pages do not offer closed source operations or invoke source-dependent reads',
  90_000,
  async (signal) => {
    const before = stack.kernelRequests().length;
    const configuration = await stack.kernel(`/v1/zones/${fixture.publicZoneId}/configuration`, { signal }, 'alice');
    expect(configuration.status).toBe(200);
    const saved = (await configuration.json()) as { configuration: { scope: string[] }; mounts: string[] };
    expect(saved.configuration.scope).toEqual([]);
    expect(saved.mounts).toEqual([]);

    const anonymous = await auth.newContext('anonymous');
    const { page, response } = await browserPage(anonymous, `/en/zones/${fixture.publicZoneId}`, {
      width: 1280,
      height: 860,
    });
    expect(response?.status()).toBe(200);
    const zonePage = page.locator('[data-zone-page]');
    await zonePage.getByRole('heading', { level: 1, name: titles.en, exact: true }).waitFor();
    await expectStaticZoneControls(page, 'en', titles.en);
    const visibleText = await page.locator('main').innerText();
    expect(visibleText).not.toMatch(
      /saved scope|mount collection|union|prepar|no subjects|0 subjects|all results|empty/i,
    );

    const reads = stack.kernelRequests().slice(before);
    expect(
      reads.filter(({ url }) =>
        /\/v1\/zones\/[^/?]+\/(?:subjects|collections)|\/v1\/(?:subjects:search|search)|\/v1\/zones\/[^/?]+:prepare/.test(
          url,
        ),
      ),
    ).toEqual([]);

    await stack.refreshKernelRequests();
    const pageReadPath = `/v1/zones/${fixture.publicZoneId}:readPage`;
    for (const view of [undefined, 'details'] as const) {
      signal.throwIfAborted();
      const directStarted = stack.kernelRequests().length;
      const base = `/en/zones/${fixture.publicZoneId}/subjects/${fixture.subjectId}`;
      const path = view ? `${base}/${view}` : base;
      const direct = await stack.request(`${stack.web}${path}`);
      const html = await direct.text();
      await stack.refreshKernelRequests();
      const sourceRequests = stack
        .kernelRequests()
        .slice(directStarted)
        .filter(({ url }) =>
          /^\/v1\/(zones|subjects|collections|search)(?:[/:]|$)/.test(new URL(url, stack.web).pathname),
        );
      const receipt = JSON.stringify({
        path,
        webStatus: direct.status,
        requestId: direct.headers.get('x-request-id'),
        sourceRequests: sourceRequests.map(({ method, url, responseStatus, failure }) => ({
          method,
          path: new URL(url, stack.web).pathname,
          status: responseStatus,
          problem: failure?.body.slice(0, 500),
        })),
      });
      expect(direct.status, receipt).toBe(404);
      expect(html).toContain('Page not found');
      expect(html).not.toContain(fixture.publicLabel);
      expect(html).not.toContain(fixture.protectedSentinel);
      expect(sourceRequests, receipt).toHaveLength(1);
      const [read] = sourceRequests;
      expect(new URL(read!.url, stack.web).pathname).toBe(pageReadPath);
      expect(read!.method).toBe('POST');
      expect(read!.responseStatus).toBe(403);
      expect(JSON.parse(read!.failure!.body).code, receipt).toBe('platform_closed');
    }
  },
);

nativeTest(
  'the same static page uses one bounded kernel read with 1, 8, and 64 unrelated Zones',
  180_000,
  async (signal) => {
    const sizes = [1, 8, 64] as const;
    let created = 0;
    const observedKernelReads: number[] = [];
    for (const size of sizes) {
      await createNativeStaticZoneGrowthResources(stack, size - created, signal);
      signal.throwIfAborted();
      created = size;
      const started = stack.kernelRequests().length;
      const response = await stack.request(`${stack.web}/en/zones/${fixture.publicZoneId}/guide`);
      expect(response.status, `${size} unrelated Zones`).toBe(200);
      await response.arrayBuffer();
      const requests = stack.kernelRequests().slice(started);
      const pageReads = requests.filter(({ url }) => url.endsWith(`/v1/zones/${fixture.publicZoneId}:readPage`));
      expect(pageReads).toHaveLength(1);
      expect(pageReads[0]?.failure).toBeUndefined();
      expect(
        requests.filter(({ url }) =>
          /\/v1\/zones(?:\?|$)|\/v1\/zones\/[^/?]+\/(?:subjects|collections)|:prepare/.test(url),
        ),
      ).toEqual([]);
      observedKernelReads.push(pageReads.length);
    }
    expect(observedKernelReads).toEqual([1, 1, 1]);
    console.info('Native Zone page growth: unrelated Zones 1/8/64; kernel page reads 1/1/1');
  },
);

nativeTest(
  'current Zone takedown removes protected copy from page and metadata for the next persona read',
  240_000,
  async (signal) => {
    const alice = await auth.signIn('alice', { context: await auth.newContext('alice') });
    const alicePage = alice.context.pages().at(-1)!;
    const previousResponse = await alicePage.goto(`${stack.web}/en/zones/${fixture.publicZoneId}`, {
      waitUntil: 'domcontentloaded',
    });
    await alicePage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    expect(previousResponse?.status()).toBe(200);
    await alicePage.getByText(fixture.protectedSentinel, { exact: true }).waitFor();

    const originalPage = await stack.kernel(
      `/v1/zones/${fixture.publicZoneId}:readPage`,
      {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ target: { route: '' }, languages: ['en'] }),
      },
      'alice',
    );
    expect(originalPage.status).toBe(200);
    expect(JSON.stringify(await originalPage.json())).toContain(fixture.protectedSentinel);
    await alice.context.close();

    const takedownBody: ZoneTakedownInput = { pointers: [...zoneDisclosurePointers] };
    const takedownPath = `/v1/zones/${fixture.publicZoneId}:takedown`;
    const takedown = await stack.kernel(
      takedownPath,
      {
        method: 'POST',
        signal,
        headers: { ...commandHeaders(), 'if-match': `"${fixture.publicRevision}"` },
        body: JSON.stringify(takedownBody),
      },
      'governor',
    );
    const takedownResponseBody = await takedown.clone().text();
    console.info(
      `Native Zone takedown request/response: ${JSON.stringify({
        method: 'POST',
        path: takedownPath,
        body: takedownBody,
        status: takedown.status,
        responseBody: takedownResponseBody,
      })}`,
    );
    expect(
      takedown.status,
      `POST ${takedownPath} ${JSON.stringify(takedownBody)} returned ${takedown.status}: ${takedownResponseBody}`,
    ).toBe(200);

    const nextPage = await stack.kernel(`/v1/zones/${fixture.publicZoneId}:readPage`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ target: { route: '' }, languages: ['en'] }),
    });
    expect(nextPage.status).toBe(200);
    const pageBody = JSON.stringify(await nextPage.json());
    expect(pageBody).toContain(copy.en);
    expect(pageBody).not.toContain(fixture.protectedSentinel);

    const metadata = await stack.kernel(`/v1/zones/${fixture.publicZoneId}`, { signal });
    expect(metadata.status).toBe(200);
    const metadataBody = JSON.stringify(await metadata.json());
    expect(metadataBody).not.toContain('Field Notes');
    expect(metadataBody).not.toContain(fixture.protectedSentinel);

    const bob = await auth.signIn('bob', { context: await auth.newContext('bob') });
    const bobPage = bob.context.pages().at(-1)!;
    const bobResponse = await bobPage.goto(`${stack.web}/en/zones/${fixture.publicZoneId}`, {
      waitUntil: 'domcontentloaded',
    });
    await bobPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    expect(bobResponse?.status()).toBe(200);
    expect(bobResponse?.headers()['cache-control']).toMatch(/private.*no-store|no-store.*private/i);
    expect(await bobResponse?.text()).not.toContain(fixture.protectedSentinel);
    await bobPage.getByText(copy.en, { exact: true }).waitFor();
    expect(await bobPage.locator('main').innerText()).not.toContain(fixture.protectedSentinel);
    expect(await bobPage.locator('[data-shell-header]').innerText()).not.toContain('Field Notes');
    const reload = await bobPage.reload({ waitUntil: 'domcontentloaded' });
    expect(reload?.status()).toBe(200);
    await bobPage.locator('html[data-hydrated]').waitFor({ state: 'attached' });
    expect(await bobPage.locator('main').innerText()).not.toContain(fixture.protectedSentinel);
    await bob.context.close();
  },
);

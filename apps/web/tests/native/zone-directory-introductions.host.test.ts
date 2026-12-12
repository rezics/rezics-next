import { expect } from 'bun:test';
import { dirname } from 'node:path';
import type { ZoneDirectoryPage } from '@rezics/client';
import type { ZoneLanguage } from '@rezics/composition';
import type { Page, Response as BrowserResponse } from 'playwright';
import type { ZoneConfigurationResponse } from '../../../../services/kernel/src/zones/contract.ts';
import { m } from '../../src/paraglide/messages.js';
import { startAuthStack } from './auth-stack.ts';
import { nativeTest } from './lifecycle.ts';
import { createNativeStaticZonesFixture } from './native-static-zones-fixture.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const english = 'Field notes on close reading.';
const traditional = '用田野筆記練習細讀。';
const renamed = 'Renamed Field Notes';
const traditionalName = '田野筆記';
const en = { locale: 'en' } as const;
const directoryPath = '/v1/zones/directory';
const introductionsAfterRename = { en: english, 'zh-Hant': traditional };
const retainedIntroduction = { 'zh-Hant': traditional };
type Introductions = ZoneConfigurationResponse['configuration']['introductions'];

function entryLink(id: string) {
  return `a[href$="/zones/${id}"]`;
}

async function readOwnerConfiguration(stack: NativeWebStack, id: string) {
  const response = await stack.kernel(`/v1/zones/${id}/configuration`, {}, 'alice');
  expect(response.status, 'Owner configuration HTTP status').toBe(200);
  return (await response.json()) as ZoneConfigurationResponse;
}

async function expectNativeDirectory(stack: NativeWebStack, id: string, introductions: Introductions) {
  const response = await stack.kernel(directoryPath);
  expect(response.status, 'Anonymous Kernel directory HTTP status').toBe(200);
  const { zones, next } = (await response.json()) as ZoneDirectoryPage;
  const entry = zones.find((zone) => zone.id === id);
  expect(
    entry,
    `Public Zone inclusion on the first page (${zones.length} rows, continuation ${Boolean(next)})`,
  ).toBeDefined();
  expect(entry?.labels.en, 'English Zone label projected by the Kernel').toBe(renamed);
  expect(entry?.labels['zh-Hant'], 'Traditional Chinese Zone label projected by the Kernel').toBe(traditionalName);
  expect(entry?.introductions, 'Localized introduction map projected by the Kernel').toEqual(introductions);
}

function directoryRequests(stack: NativeWebStack, from: number) {
  return stack
    .kernelRequests()
    .slice(from)
    .filter(
      ({ url, method, fixtureRequest }) =>
        !fixtureRequest && method === 'GET' && new URL(url, stack.kernelOrigin).pathname === directoryPath,
    );
}

async function expectAnonymousDirectoryDocument(
  stack: NativeWebStack,
  id: string,
  locale: 'en' | 'zh-Hant',
  introduction: string | undefined,
  filter?: { primaryLanguage: ZoneLanguage; listed: boolean },
) {
  const started = stack.kernelRequests().length;
  const path = `/${locale}/zones${filter ? `?primaryLanguage=${filter.primaryLanguage}` : ''}`;
  const response = await stack.request(path);
  const requests = directoryRequests(stack, started).map(({ responseStatus, authorization, url }) => ({
    status: responseStatus,
    anonymous: authorization === null,
    primaryLanguage: new URL(url, stack.kernelOrigin).searchParams.get('primaryLanguage'),
  }));
  expect(response.status, `${path} Web status, directory reads ${JSON.stringify(requests)}`).toBe(200);
  expect(response.headers.get('content-type')).toContain('text/html');
  expect(requests.length, `${path} performed an actual Kernel directory read`).toBeGreaterThan(0);
  expect(
    requests.every(
      ({ status, anonymous, primaryLanguage }) =>
        status === 200 && anonymous && primaryLanguage === (filter?.primaryLanguage ?? null),
    ),
  ).toBe(true);

  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({
    settings: { disableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableCSSFileLoading: true },
  });
  try {
    window.document.body.innerHTML = await response.text();
    const directory = window.document.querySelector('[data-slot="zone-directory"]');
    expect(directory?.querySelector('h1')?.textContent, `${path} directory heading`).toBe(
      filter ? m.zone_directory_heading({}, { locale }) : m.following_kind_zone({}, { locale }),
    );
    const form = directory?.querySelector('form[method="get"]');
    expect(form?.getAttribute('action')).toBe(`/${locale}/zones`);
    expect(form?.querySelector('[name="view"]')?.getAttribute('value')).toBe('all');
    if (!filter) expect(directory?.querySelector('a[href$="?view=all"]')).toBeTruthy();
    const language = form?.querySelector('select');
    expect(language?.getAttribute('name')).toBe('primaryLanguage');
    expect(language?.value).toBe(filter?.primaryLanguage ?? '');
    expect(form?.querySelector('button[type="submit"]')).toBeTruthy();
    expect(form?.querySelector('[name="cursor"], [name="directoryCursor"]')).toBeNull();
    const card = directory?.querySelector(entryLink(id))?.closest('[role="article"]');
    if (filter?.listed === false) {
      expect(card, `${path} must exclude a translation without this primary language`).toBeFalsy();
      return;
    }
    expect(card, `${path} card linking to the selected Zone ID`).toBeTruthy();
    expect(card?.querySelector('h2')?.textContent, `${path} card label`).toBe(
      locale === 'en' ? renamed : traditionalName,
    );
    const description = card?.querySelector('[data-slot="card-description"]');
    expect(description?.textContent, `${path} card introduction`).toBe(introduction);
    expect(description?.getAttribute('lang'), `${path} introduction language`).toBe(
      introduction === undefined ? undefined : locale,
    );
  } finally {
    await window.happyDOM.close();
  }
}

async function saveNativeConfiguration(stack: NativeWebStack, current: ZoneConfigurationResponse) {
  const response = await stack.kernel(
    `/v1/zones/${current.zone.id}/configuration`,
    {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        'if-match': `"${current.zone.revision}"`,
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
      },
      body: JSON.stringify({ configuration: current.configuration, mounts: current.mounts }),
    },
    'alice',
  );
  expect(response.status, 'Owner native configuration save').toBe(200);
}

nativeTest('anonymous Zone directory projects saved introductions through native HTTP', 600_000, async () => {
  const stack = await startNativeWebStack();
  try {
    const { publicZoneId: id } = await createNativeStaticZonesFixture(stack);
    const initial = await readOwnerConfiguration(stack, id);
    expect(initial.zone.visibility).toBe('public');
    initial.configuration.introductions = introductionsAfterRename;
    await saveNativeConfiguration(stack, initial);

    const bilingual = await readOwnerConfiguration(stack, id);
    expect(bilingual.configuration.introductions).toEqual(introductionsAfterRename);
    bilingual.configuration.labels.en = renamed;
    bilingual.configuration.primaryLanguage = 'en';
    await saveNativeConfiguration(stack, bilingual);
    await expectNativeDirectory(stack, id, introductionsAfterRename);
    await expectAnonymousDirectoryDocument(stack, id, 'en', english);

    const renamedHead = await readOwnerConfiguration(stack, id);
    expect(renamedHead.configuration.labels.en).toBe(renamed);
    renamedHead.configuration.introductions = retainedIntroduction;
    await saveNativeConfiguration(stack, renamedHead);
    await expectNativeDirectory(stack, id, retainedIntroduction);
    await expectAnonymousDirectoryDocument(stack, id, 'en', undefined);
    await expectAnonymousDirectoryDocument(stack, id, 'zh-Hant', traditional);
    await expectAnonymousDirectoryDocument(stack, id, 'zh-Hant', traditional, { primaryLanguage: 'en', listed: true });
    await expectAnonymousDirectoryDocument(stack, id, 'zh-Hant', undefined, {
      primaryLanguage: 'zh-Hant',
      listed: false,
    });
    const final = await readOwnerConfiguration(stack, id);
    expect(final.zone.visibility).toBe('public');
    expect(final.configuration.introductions).toEqual(retainedIntroduction);
  } finally {
    await stack.stop();
  }
});

async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

async function openEditor(page: Page, navigate: () => Promise<unknown>) {
  await navigate();
  await hydrated(page);
  await page.locator('#zone-introduction-en:enabled').waitFor();
}

function editorStatus(page: Page, text: string) {
  return page.getByRole('status').and(page.getByText(text, { exact: true }));
}

async function expectDirtyDraft(page: Page) {
  expect(
    await editorStatus(page, m.zone_editor_dirty({}, en)).isVisible(),
    'The visible editor must acknowledge the input as an unsaved draft',
  ).toBe(true);
}

async function save(page: Page) {
  await expectDirtyDraft(page);
  expect(
    await page.locator('#zone-introduction-en').isEnabled(),
    'The current owner draft must allow configuration edits before Save',
  ).toBe(true);
  const button = page.getByRole('button', { name: m.zone_editor_save({}, en), exact: true });
  expect(await button.isEnabled(), 'The current dirty draft must have write admission before Save').toBe(true);
  await button.click();
  await editorStatus(page, m.zone_editor_saved({}, en)).waitFor();
  expect(await button.isDisabled()).toBe(true);
}

async function visitDirectory(
  page: Page,
  id: string,
  locale: 'en' | 'zh-Hant',
  introduction: string | undefined,
  navigate: () => Promise<BrowserResponse | null>,
) {
  const response = await navigate();
  expect(response?.status(), `${locale} anonymous directory navigation status`).toBe(200);
  const directory = page.locator('[data-slot="zone-directory"]');
  await directory.getByRole('heading', { name: m.following_kind_zone({}, { locale }), level: 1 }).waitFor();
  await directory.getByRole('link', { name: m.rw_zones_all({}, { locale }), exact: true }).waitFor();
  const card = directory.getByRole('article').filter({ has: page.locator(entryLink(id)) });
  await card.waitFor();
  await card
    .getByRole('heading', { name: locale === 'en' ? renamed : traditionalName, level: 2, exact: true })
    .waitFor();
  const description = card.locator('[data-slot="card-description"]');
  if (introduction === undefined) {
    expect(await description.count()).toBe(0);
  } else {
    await description.getByText(introduction, { exact: true }).waitFor();
    expect(await description.getAttribute('lang')).toBe(locale);
  }
}

nativeTest(
  'a Zone owner saves directory translations through the mounted editor without changing visibility',
  600_000,
  async () => {
    const stack = await startNativeWebStack();
    try {
      const auth = await startAuthStack(stack);
      try {
        const fixture = await createNativeStaticZonesFixture(stack);
        const owner = await auth.signIn('alice', { returnTo: '/en/my/zones' });
        const page = owner.context.pages().at(-1)!;
        page.setDefaultTimeout(30_000);
        await hydrated(page);
        const started = stack.kernelRequests().length;
        const edit = page.getByRole('link', {
          name: m.zones_owner_configure_named({ title: 'Field Notes' }, en),
          exact: true,
        });
        await openEditor(page, () => edit.click());
        await page.waitForURL((url) => url.pathname === `/en/my/zones/${fixture.publicZoneId}/edit`);
        const introductions = page.locator('#zone-introductions');
        await introductions.getByText(m.zone_editor_introductions({}, en), { exact: true }).waitFor();
        const englishInput = introductions.locator('textarea[lang="en"]');
        const traditionalInput = introductions.locator('textarea[lang="zh-Hant"]');
        const revealTranslations = () =>
          introductions
            .locator('summary')
            .filter({ hasText: m.zone_name_translations({}, en) })
            .click();
        await englishInput.fill(english);
        await expectDirtyDraft(page);
        await revealTranslations();
        await traditionalInput.fill(traditional);
        expect(await englishInput.inputValue()).toBe(english);
        expect(await traditionalInput.inputValue()).toBe(traditional);
        await save(page);

        await openEditor(page, () => page.reload({ waitUntil: 'domcontentloaded' }));
        await englishInput.waitFor();
        expect(await englishInput.inputValue()).toBe(english);
        await revealTranslations();
        expect(await traditionalInput.inputValue()).toBe(traditional);
        await page.locator('#zone-label-en').fill(renamed);
        await save(page);
        expect(await englishInput.inputValue()).toBe(english);
        expect(await traditionalInput.inputValue()).toBe(traditional);

        const anonymous = await auth.context('anonymous');
        const visitor = await anonymous.newPage();
        visitor.setDefaultTimeout(30_000);
        const ownerHead = await readOwnerConfiguration(stack, fixture.publicZoneId);
        expect(ownerHead.configuration.labels.en).toBe(renamed);
        expect(ownerHead.configuration.introductions).toEqual(introductionsAfterRename);
        await expectNativeDirectory(stack, fixture.publicZoneId, introductionsAfterRename);
        await visitDirectory(visitor, fixture.publicZoneId, 'en', english, () =>
          visitor.goto(`${stack.web}/en/zones`, { waitUntil: 'domcontentloaded' }),
        );

        await englishInput.fill('');
        await save(page);
        await openEditor(page, () => page.reload({ waitUntil: 'domcontentloaded' }));
        await englishInput.waitFor();
        expect(await englishInput.inputValue()).toBe('');
        await revealTranslations();
        expect(await traditionalInput.inputValue()).toBe(traditional);

        await expectNativeDirectory(stack, fixture.publicZoneId, retainedIntroduction);
        await visitDirectory(visitor, fixture.publicZoneId, 'en', undefined, () =>
          visitor.reload({ waitUntil: 'domcontentloaded' }),
        );
        await visitDirectory(visitor, fixture.publicZoneId, 'zh-Hant', traditional, () =>
          visitor.goto(`${stack.web}/zh-Hant/zones`, { waitUntil: 'domcontentloaded' }),
        );
        const metadata = await stack.kernel(`/v1/zones/${fixture.publicZoneId}`);
        expect(metadata.status).toBe(200);
        expect((await metadata.json()).zone.visibility).toBe('public');
        const { configuration: savedConfiguration } = await readOwnerConfiguration(stack, fixture.publicZoneId);
        expect(savedConfiguration.introductions).toEqual(retainedIntroduction);
        expect(savedConfiguration.labels.en).toBe(renamed);

        const observed = stack
          .kernelRequests()
          .slice(started)
          .filter((request) => !request.fixtureRequest);
        const configuration = observed.filter(
          ({ url }) => new URL(url, stack.web).pathname === `/v1/zones/${fixture.publicZoneId}/configuration`,
        );
        expect(
          configuration.filter(({ method, responseStatus }) => method === 'GET' && responseStatus === 200).length,
        ).toBeGreaterThanOrEqual(3);
        const writes = configuration.filter(({ method }) => method === 'PUT');
        expect(writes.map(({ responseStatus }) => responseStatus)).toEqual([200, 200, 200]);
        expect(
          writes.every(({ authorization, ifMatch, idempotencyKey }) => authorization && ifMatch && idempotencyKey),
        ).toBe(true);
        expect(new Set(writes.map(({ ifMatch }) => ifMatch)).size).toBe(3);
        const directories = directoryRequests(stack, started);
        expect(directories.length).toBeGreaterThanOrEqual(3);
        expect(
          directories.every(({ responseStatus, authorization }) => responseStatus === 200 && authorization === null),
        ).toBe(true);
        expect(
          observed.some(
            ({ method, url }) => method === 'POST' && new URL(url, stack.web).pathname.endsWith(':publish'),
          ),
        ).toBe(false);
      } finally {
        await auth.stop();
      }
    } finally {
      await stack.stop();
    }
  },
);

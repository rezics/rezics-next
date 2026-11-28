import { expect } from 'bun:test';
import type { Page } from 'playwright';
import { m } from '../../src/paraglide/messages.js';
import { startAuthStack } from './auth-stack.ts';
import { nativeTest } from './lifecycle.ts';
import { createNativeStaticZonesFixture } from './native-static-zones-fixture.ts';
import { startNativeWebStack } from './stack.ts';

const english = 'Field notes on close reading.';
const traditional = '用田野筆記練習細讀。';
const renamed = 'Renamed Field Notes';
const en = { locale: 'en' } as const;
const zhHant = { locale: 'zh-Hant' } as const;

async function hydrated(page: Page) {
  await page.locator('html[data-hydrated]').waitFor({ state: 'attached' });
}

async function openEditor(page: Page, id: string, navigate: () => Promise<unknown>) {
  const origin = new URL(page.url()).origin;
  // A new document can display server-rendered fields before the browser renews the Zone owner read.
  const [read] = await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url());
      const payload = url.searchParams.get('payload');
      return (
        url.origin === origin &&
        url.pathname.startsWith('/_serverFn/') &&
        response.request().method() === 'GET' &&
        payload?.includes(JSON.stringify(id)) === true &&
        payload.includes('"admission"')
      );
    }),
    navigate(),
  ]);
  expect(read.ok()).toBe(true);
  expect(await read.finished()).toBeNull();
  await hydrated(page);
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
        await openEditor(page, fixture.publicZoneId, () => edit.click());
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

        await openEditor(page, fixture.publicZoneId, () => page.reload({ waitUntil: 'domcontentloaded' }));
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
        await visitor.goto(`${stack.web}/en/zones`, { waitUntil: 'domcontentloaded' });
        const englishCard = visitor.getByRole('article', { name: renamed, exact: true });
        await englishCard.getByText(english, { exact: true }).waitFor();
        expect(await englishCard.locator('[data-slot="card-description"]').getAttribute('lang')).toBe('en');

        await englishInput.fill('');
        await save(page);
        await openEditor(page, fixture.publicZoneId, () => page.reload({ waitUntil: 'domcontentloaded' }));
        await englishInput.waitFor();
        expect(await englishInput.inputValue()).toBe('');
        await revealTranslations();
        expect(await traditionalInput.inputValue()).toBe(traditional);

        await visitor.reload({ waitUntil: 'domcontentloaded' });
        await englishCard.waitFor();
        expect(await englishCard.locator('[data-slot="card-description"]').count()).toBe(0);
        await visitor.goto(`${stack.web}/zh-Hant/zones`, { waitUntil: 'domcontentloaded' });
        await visitor.getByRole('heading', { name: m.zone_directory_heading({}, zhHant), level: 1 }).waitFor();
        const traditionalCard = visitor.getByRole('article', { name: '田野筆記', exact: true });
        await traditionalCard.getByText(traditional, { exact: true }).waitFor();
        expect(await traditionalCard.locator('[data-slot="card-description"]').getAttribute('lang')).toBe('zh-Hant');
        expect(await traditionalCard.getByText(english, { exact: true }).count()).toBe(0);
        const metadata = await stack.kernel(`/v1/zones/${fixture.publicZoneId}`);
        expect(metadata.status).toBe(200);
        expect((await metadata.json()).zone.visibility).toBe('public');
        const retained = await stack.kernel(`/v1/zones/${fixture.publicZoneId}/configuration`, {}, 'alice');
        expect(retained.status).toBe(200);
        const savedConfiguration = (await retained.json()).configuration;
        expect(savedConfiguration.introductions).toEqual({ 'zh-Hant': traditional });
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
        const directories = observed.filter(
          ({ url, method }) => method === 'GET' && new URL(url, stack.web).pathname === '/v1/zones/directory',
        );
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

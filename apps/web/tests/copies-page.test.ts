import { chooseBrowserSelect } from './support/browser-select';
import { expect, test } from 'bun:test';
import {
  article,
  chooseEdition,
  calls,
  copies,
  edition,
  lists,
  observe,
  open,
  refuseNextCopyWriteOnce,
  reset,
  zebra,
} from './library-copies.browser';
import { browserSessionToken } from './session-token';
import zhHans from '../messages/zh-Hans.json';

const timeout = 300_000;

test(
  'add opens a responsive one-form surface and edit reuses it with the copy values',
  async () => {
    reset();
    const { page } = await open('/en/library/copies');
    try {
      const readCount = lists().length;
      expect(readCount).toBe(1);
      await page.getByRole('button', { name: 'Add a copy' }).click();
      expect(lists()).toHaveLength(readCount);
      expect(calls.some((call) => call.method === 'GET' && call.path.startsWith('/v1/copies/'))).toBe(false);
      const surface = page.getByRole('dialog');
      await surface.waitFor();
      const form = surface.getByRole('form', { name: 'Add a copy' });
      expect(await form.getByLabel('Work or edition').count()).toBe(1);
      expect(await form.getByLabel('Status').count()).toBe(0);
      await chooseEdition(page, zebra);
      await form.getByLabel('Status').waitFor();
      await chooseBrowserSelect(form.getByRole('combobox', { name: 'Kind', exact: true }), 'Physical');
      expect(await form.getByRole('combobox', { name: 'Status', exact: true }).innerText()).toBe('Owned');
      expect(await surface.getByRole('form').count()).toBe(1);
      expect(await form.getByLabel('Location').isVisible()).toBe(false);
      await surface.getByRole('button', { name: 'More' }).click();
      expect(await form.getByLabel('Location').isVisible()).toBe(true);
      await surface.getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();

      const row = article(page, 'First copy');
      await row.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const edit = page.getByRole('dialog');
      await edit.waitFor();
      await edit.getByRole('button', { name: 'More' }).click();
      expect(await edit.getByRole('combobox', { name: 'New status' }).innerText()).toBe('Owned');
      expect(await edit.getByLabel('Location').inputValue()).toBe('Study');
      expect(await edit.getByLabel('Source').inputValue()).toBe('Bookshop');
      expect(await edit.getByLabel('Note').inputValue()).toBe('First copy');
    } finally {
      await page.context().close();
    }

    const phone = await open('/en/library/copies', { width: 390, height: 844 });
    try {
      await phone.page.getByRole('button', { name: 'Add a copy' }).click();
      const sheet = phone.page.getByRole('dialog');
      await sheet.waitFor();
      expect(await sheet.evaluate((element) => getComputedStyle(element).position)).toBe('fixed');
      expect(await sheet.evaluate((element) => element.getBoundingClientRect().bottom)).toBeGreaterThan(800);
    } finally {
      await phone.page.context().close();
    }
  },
  timeout,
);

test(
  'dates use the locale calendar picker and never a native date input',
  async () => {
    reset();
    const { page } = await open('/zh-Hans/library/copies');
    try {
      await page.getByRole('button', { name: zhHans.library_copy_add }).click();
      const surface = page.getByRole('dialog');
      await surface.waitFor();
      const form = surface.getByRole('form', { name: zhHans.library_copy_add });
      await chooseEdition(page, zebra, zhHans.library_copy_edition);
      await form.getByLabel(zhHans.library_copy_status).waitFor();
      const details = form.getByRole('button', { name: zhHans.library_copy_more, exact: true });
      expect(await details.getAttribute('aria-expanded')).toBe('false');
      await details.click();
      expect(await form.getByRole('button', { name: zhHans.library_copy_less }).getAttribute('aria-expanded')).toBe(
        'true',
      );
      expect(await page.locator('input[type=date]').count()).toBe(0);
      await surface.getByRole('button', { name: zhHans.library_copy_acquired }).click();
      expect(await page.getByRole('grid').count()).toBe(1);
      expect(await page.getByRole('grid').getAttribute('aria-label')).toBeTruthy();
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'saving, validation refusal and conflict preserve the existing write and error behaviour',
  async () => {
    reset();
    const { page, access } = await open('/en/library/copies');
    try {
      const guard = await browserSessionToken(page);
      expect(guard).toBeTruthy();
      const row = article(page, 'First copy');
      await row.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('button', { name: 'More' }).click();
      await dialog.getByLabel('Location').fill('Hall');
      const requests = observe(page);
      await dialog.getByRole('button', { name: 'Save' }).click();
      await dialog.waitFor({ state: 'detached' });
      expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
      expect(calls.find((call) => call.method === 'PATCH')?.authorization).toBe(`Bearer ${access}`);
      expect(requests).toHaveLength(1);
      expect(requests[0]!.headers()['x-csrf-token']).toBe(guard);

      await page.getByRole('button', { name: 'Add a copy' }).click();
      const add = page.getByRole('dialog');
      refuseNextCopyWriteOnce();
      await chooseEdition(page, zebra);
      await add.getByLabel('Status').waitFor();
      await chooseBrowserSelect(add.getByRole('combobox', { name: 'Kind', exact: true }), 'Physical');
      await chooseBrowserSelect(add.getByRole('combobox', { name: 'Status', exact: true }), 'Owned');
      await add.getByRole('button', { name: 'Add copy' }).click();
      await add.getByRole('alert').waitFor();
      expect(await add.getByLabel('Work or edition').inputValue()).toBe(zebra.label);
      expect(calls.filter((call) => call.method === 'POST')).toHaveLength(1);
      expect(calls.find((call) => call.method === 'POST')).toMatchObject({
        body: { subjectId: edition, kind: 'physical', status: 'owned' },
      });

      await add.getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: 'Discard' }).click();
      const current = article(page, 'First copy');
      await current.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const edit = page.getByRole('dialog');
      await edit.getByRole('button', { name: 'More' }).click();
      const subjectCopy = copies.find((copy) => copy.note === 'First copy')!;
      subjectCopy.revision += 1;
      await edit.getByLabel('Note').fill('Still here');
      await edit.getByRole('button', { name: 'Save' }).click();
      await edit.getByRole('alert').waitFor();
      expect(await edit.getByRole('button', { name: 'Save' }).isEnabled()).toBe(false);
      expect(await edit.getByLabel('Note').inputValue()).toBe('Still here');
      expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(2);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'the full-width subject link remains independent from opening the copy editor',
  async () => {
    reset();
    const { page, origin } = await open('/en/library/copies');
    try {
      const row = article(page, 'First copy');
      expect(await row.getByRole('link', { name: 'Open exact copy' }).isVisible()).toBe(true);
      const link = row.locator('[data-slot="list-row-link"]');
      const rowBox = await row.boundingBox();
      const linkBox = await link.boundingBox();
      expect(rowBox && linkBox && linkBox.width).toBeGreaterThanOrEqual(rowBox!.width - 12);
      await row.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      expect(page.url()).toBe(origin + '/en/library/copies');
      await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
      await page.mouse.click(rowBox!.x + 40, rowBox!.y + Math.min(rowBox!.height / 2, 50));
      await page.waitForURL((url) => url.pathname.includes(`/subjects/${edition}/`));
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

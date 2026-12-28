import { chooseBrowserSelect } from './support/browser-select';
import { expect, test } from 'bun:test';
import {
  article,
  chooseEdition,
  calls,
  copyHistory,
  copyLoans,
  copies,
  edition,
  hiddenSubjectId,
  lists,
  make,
  newSubject,
  newEdition,
  observe,
  open,
  pageLimit,
  reset,
  setSerial,
  uuid,
  zebra,
} from './library-copies.browser';
import { slug } from '@rezics/definitions/slug';
import { browserSessionToken } from './session-token';
import { expect as playExpect } from 'playwright/test';
import type { Page } from 'playwright';
import { m } from '../src/paraglide/messages.js';
import { illustrativeLoanPage } from '../src/kernel/fake/loans';

const timeout = 300_000;
function decodedKey(value: string | null): string {
  const decoded = JSON.parse(value ?? 'null') as string;
  expect(value).toBe(JSON.stringify(decoded));
  expect(decoded).toMatch(uuid);
  return decoded;
}

test(
  'an empty selected subject page resolves copy choices from the subject and sends the selected kind',
  async () => {
    reset();
    copies.length = 0;
    calls.length = 0;
    const { page } = await open(`/en/library/copies?subjectId=${encodeURIComponent(edition)}`);
    try {
      const subjectReads = calls.filter((call) => call.method === 'GET' && call.path === `/v1/subjects/${edition}`);
      expect(subjectReads).toHaveLength(1);
      expect(await page.locator('main').getByRole('button', { name: 'Add a copy' }).count()).toBe(1);

      await page.locator('main').getByRole('button', { name: 'Add a copy' }).click();
      const form = page.getByRole('dialog').getByRole('form', { name: 'Add a copy' });
      await chooseBrowserSelect(form.getByRole('combobox', { name: 'Kind', exact: true }), 'Digital');
      await chooseBrowserSelect(form.getByRole('combobox', { name: 'Status', exact: true }), 'Owned');
      await form.getByRole('button', { name: 'More' }).click();
      await form.getByLabel('Note').fill('Digital copy');
      await form.getByRole('button', { name: 'Add copy' }).click();
      await article(page, 'Digital copy').waitFor({ timeout: 15_000 });

      const create = calls.find((call) => call.method === 'POST' && call.path === '/v1/copies');
      expect(create?.body).toEqual({
        subjectId: edition,
        kind: 'digital',
        status: 'owned',
        location: null,
        source: null,
        acquiredOn: null,
        disposedOn: null,
        note: 'Digital copy',
      });
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a signed-in person lists their copies and adds one with its status, location, source, dates and note',
  async () => {
    reset();
    const { page, access, origin, response } = await open('/en/library/copies');
    try {
      expect(response?.status()).toBe(200);
      expect(response?.headers()['cache-control'] ?? '').toMatch(/\bno-store\b/);
      const main = page.locator('main');
      expect(await main.getByRole('heading', { level: 1 }).innerText()).toBe('Copies');
      const first = article(page, 'First copy');
      expect(await first.getByRole('link', { name: 'Zebra story' }).getAttribute('href')).toBe(
        `/en/subjects/${edition}/${slug('Zebra story')}`,
      );
      const pointReads = () => calls.filter((call) => call.method === 'GET' && /^\/v1\/copies\//.test(call.path));
      expect(pointReads()).toHaveLength(0);
      expect(await first.innerText()).toContain('Jan 1, 2030');
      expect(await first.innerText()).toContain('Study');
      expect(await first.innerText()).toContain('First copy');
      expect(await first.locator('form').count()).toBe(0);
      expect(await first.locator('[data-slot=cover]').count()).toBe(1);
      expect(await main.getByRole('textbox', { name: 'Copy ID' }).count()).toBe(0);
      await main.getByText(m.library_copy_find_id({}, { locale: 'en' }), { exact: true }).click();
      await page.getByRole('dialog').getByRole('textbox', { name: 'Copy ID' }).waitFor();
      expect(await page.locator('main input, main select').count()).toBe(0);
      await page.keyboard.press('Escape');
      const waiting = article(page, 'Waiting');
      expect(await waiting.innerText()).toContain('Unavailable');
      await waiting.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy', exact: true }).click();
      const legacy = page.getByRole('dialog').getByRole('form', { name: 'Edit copy' });
      await legacy.getByRole('button', { name: 'More', exact: true }).click();
      expect(await legacy.getByRole('combobox', { name: 'New status' }).count()).toBe(0);
      expect(await legacy.getByLabel('Note').inputValue()).toBe('Waiting');
      expect(await legacy.getByRole('button', { name: 'Save' }).isEnabled()).toBe(true);
      expect(await legacy.getByRole('button', { name: 'Delete', exact: true }).isEnabled()).toBe(true);
      await legacy.getByRole('button', { name: 'Cancel', exact: true }).click();
      expect(await main.innerHTML()).not.toContain(hiddenSubjectId);
      expect(await main.innerText()).not.toContain('Secret other copy');
      const reads = lists();
      expect(reads.length).toBeGreaterThan(0);
      expect(
        reads.every(
          (call) =>
            call.view === 'FULL' &&
            call.limit === pageLimit &&
            call.authorization === `Bearer ${access}` &&
            !new URLSearchParams(call.search).has('subjectId'),
        ),
      ).toBe(true);
      expect(pointReads()).toHaveLength(1);
      expect(new URLSearchParams(pointReads()[0]!.search).get('presentation')).toBe('FULL');

      await main.getByRole('button', { name: 'Add a copy' }).click();
      const add = page.getByRole('dialog').getByRole('form', { name: 'Add a copy' });
      const picker = add.getByRole('combobox', { name: m.library_copy_edition(), exact: true });
      await playExpect(picker).toHaveAccessibleDescription(m.library_copy_edition_hint());
      const tooLong = 'x'.repeat(65);
      await picker.fill(tooLong);
      await playExpect(add.getByText(m.library_copy_lookup_limit(), { exact: true })).toBeVisible();
      await playExpect(picker).toHaveValue(tooLong);
      await playExpect(picker).toHaveAccessibleDescription(m.library_copy_edition_hint());
      await playExpect(add.locator('input[name="subjectId"]')).toHaveValue('');
      await chooseEdition(page, newEdition);
      await playExpect(add.getByText(m.library_copy_lookup_limit(), { exact: true })).toHaveCount(0);
      await add.getByRole('button', { name: 'More' }).click();
      const key = await add.locator('input[name="idempotencyKey"]').inputValue();
      await chooseBrowserSelect(add.getByRole('combobox', { name: 'Status', exact: true }), 'Disposed');
      await add.getByLabel('Location').fill('Shelf');
      await add.getByLabel('Source').fill('Shop');
      await pickDate(page, 'Acquired', '2030-02-02');
      await pickDate(page, 'Disposed on', '2030-02-20');
      await add.getByLabel('Note').fill('Second shelf');
      const requests = observe(page);
      await add.getByRole('button', { name: 'Add copy' }).click();
      const created = article(page, 'Second shelf');
      await created.waitFor({ timeout: 15_000 });
      expect(requests).toHaveLength(1);
      const csrf = await browserSessionToken(page);
      expect(csrf).toBeTruthy();
      expect(requests[0]!.headers()['x-csrf-token']).toBe(csrf);
      expect(new URL(requests[0]!.url()).origin).toBe(origin);
      const posts = calls.filter((call) => call.method === 'POST' && call.path === '/v1/copies');
      expect(posts).toHaveLength(1);
      expect(decodedKey(posts[0]!.key)).toBe(key);
      expect(posts[0]?.authorization).toBe(`Bearer ${access}`);
      expect(posts[0]?.body).toEqual({
        subjectId: newSubject,
        kind: 'physical',
        status: 'disposed',
        location: 'Shelf',
        source: 'Shop',
        acquiredOn: '2030-02-02',
        disposedOn: '2030-02-20',
        note: 'Second shelf',
      });
      expect(await created.getByRole('link', { name: newEdition.label }).isVisible()).toBe(true);
      expect(await created.innerText()).toContain('Feb 2, 2030');
      expect(await created.innerText()).toContain('Feb 20, 2030');
      expect(await created.innerText()).not.toContain(newSubject);
      expect(await copyHistory(created)).toEqual(['physical', 'disposed']);
      expect(await created.innerText()).toContain('Shelf');
      expect(await created.innerText()).toContain('Second shelf');

      await page.goto(`${origin}/en/library/copies?subjectId=${encodeURIComponent(edition)}`, {
        waitUntil: 'networkidle',
      });
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      expect(await main.innerText()).toContain('First copy');
      expect(await main.innerText()).toContain('Zebra story');
      expect(await main.locator('[data-slot="list-row"]').count()).toBe(1);
      expect(await main.innerText()).not.toContain('Waiting');
      expect(await main.innerText()).not.toContain('Second shelf');
      await main.getByRole('button', { name: 'Add a copy' }).click();
      const filteredAdd = page.getByRole('dialog').getByRole('form', { name: 'Add a copy' });
      expect(await filteredAdd.locator('input[name="subjectId"]').inputValue()).toBe(edition);
      expect(await filteredAdd.getByRole('combobox', { name: 'Kind', exact: true }).innerText()).toBe('Physical');
      expect(await filteredAdd.getByRole('combobox', { name: 'Status', exact: true }).innerText()).toBe('Owned');
      expect(await filteredAdd.getByRole('combobox', { name: 'Work or edition' }).count()).toBe(0);
      const filtered = lists().at(-1);
      expect(filtered?.view).toBe('FULL');
      expect(filtered?.limit).toBe(pageLimit);
      expect(new URLSearchParams(filtered?.search ?? '').get('subjectId')).toBe(edition);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a Copy label and a new phone session open and edit the exact holding',
  async () => {
    reset();
    const original = copies[0]!;
    const sibling = make({
      accountId: 'alice',
      subjectId: edition,
      subject: zebra,
      kind: 'physical',
      status: 'owned',
      location: 'Elsewhere',
      source: null,
      acquiredOn: null,
      disposedOn: null,
      note: 'Same edition, another copy',
    });
    copies.push(sibling);
    const [otherLoan, selectedLoan] = illustrativeLoanPage('open').items;
    copyLoans.push(
      { copy: { ...otherLoan!.copy, id: original.id }, loan: { ...otherLoan!.loan, copyId: original.id } },
      { copy: { ...selectedLoan!.copy, id: sibling.id }, loan: { ...selectedLoan!.loan, copyId: sibling.id } },
    );

    const { page: inventory } = await open(`/en/library/copies?subjectId=${edition}`);
    const path = `/en/library/copies/${sibling.id}`;
    let phone: Page | undefined;
    try {
      expect(
        await article(inventory, sibling.note!)
          .getByRole('link', { name: m.library_copy_open_exact({}, { locale: 'en' }) })
          .getAttribute('href'),
      ).toBe(path);
      // The updated note can only come from a fresh read after the inventory loaded.
      sibling.note = 'Updated note on the selected copy';
      calls.length = 0;
      await inventory.getByText(m.library_copy_find_id({}, { locale: 'en' }), { exact: true }).click();
      await inventory.getByRole('textbox', { name: 'Copy ID' }).fill(sibling.id);
      await inventory
        .getByRole('dialog')
        .getByRole('button', { name: m.library_copy_open_exact({}, { locale: 'en' }) })
        .click();
      await inventory.waitForURL(`**${path}`);
      await inventory.getByRole('heading', { name: 'Copy details', exact: true, level: 1 }).waitFor();
      await article(inventory, sibling.note).getByText(sibling.id, { exact: true }).waitFor();
      expect(calls.filter((call) => call.path === `/v1/copies/${sibling.id}` && call.method === 'GET')).toHaveLength(1);
      expect(await article(inventory, original.note!).count()).toBe(0);
      expect(lists()).toHaveLength(0);

      calls.length = 0;
      phone = (await open(path, { width: 390, height: 844 })).page;
      await article(phone, sibling.note!).waitFor();
      await phone.getByRole('button', { name: 'Edit copy' }).click();
      const form = phone.getByRole('dialog').getByRole('form', { name: 'Edit copy' });
      await form.getByRole('button', { name: 'More' }).click();
      await form.getByLabel('Location').fill('New location');
      await form.getByRole('button', { name: 'Save' }).click();
      await phone.getByText('Copy saved.', { exact: true }).waitFor();
      expect(await article(phone, sibling.note!).innerText()).toContain('New location');
      expect(lists()).toHaveLength(0);
      const copyCalls = calls.filter((call) => /^\/v1\/copies\//.test(call.path));
      expect(copyCalls.map((call) => [call.method, call.path])).toEqual([
        ['GET', `/v1/copies/${sibling.id}`],
        ['PATCH', `/v1/copies/${sibling.id}`],
      ]);
      expect(new URLSearchParams(copyCalls[0]!.search).get('presentation')).toBe('FULL');
      expect(original.location).toBe('Study');

      await phone.getByRole('button', { name: 'Edit copy' }).click();
      const openLoan = phone.getByRole('dialog').getByRole('link', { name: 'Loan details' });
      const loanPath = `/en/library/loans/${selectedLoan!.loan.id}`;
      expect(await openLoan.getAttribute('href')).toBe(loanPath);
      const recorded = copyLoans[1]!;
      copyLoans[1] = {
        ...recorded,
        loan: { ...recorded.loan, revision: recorded.loan.revision + 1, dueOn: '2030-02-01' },
      };
      await openLoan.click();
      await phone.waitForURL(`**${loanPath}`);
      await phone.getByText('2030-02-01', { exact: true }).waitFor();
      expect(await phone.locator('main').getByText(sibling.id, { exact: true }).count()).toBe(1);
      expect(await phone.locator('main').getByText(original.id, { exact: true }).count()).toBe(0);
      expect(
        calls
          .filter(({ method, path }) => method === 'GET' && /^\/v1\/copy-loans\//.test(path))
          .map(({ path }) => path),
      ).toEqual([`/v1/copy-loans/${selectedLoan!.loan.id}`]);
    } finally {
      await phone?.context().close();
      await inventory.context().close();
    }
  },
  timeout,
);

test(
  'two copies of one edition stay separate through edits and deletion',
  async () => {
    copies.length = 0;
    calls.length = 0;
    setSerial(200);
    const desk = make({
      accountId: 'alice',
      subjectId: edition,
      subject: zebra,
      kind: 'physical',
      status: 'owned',
      location: 'Desk',
      source: 'Shop',
      acquiredOn: '2030-03-03',
      disposedOn: null,
      note: 'Desk copy',
    });
    const spare = make({
      accountId: 'alice',
      subjectId: edition,
      subject: zebra,
      kind: 'physical',
      status: 'owned',
      location: 'Box',
      source: 'Gift',
      acquiredOn: null,
      disposedOn: null,
      note: 'Spare copy',
    });
    copies.push(desk, spare);
    const { page, access } = await open('/en/library/copies');
    try {
      expect(await page.locator('main').getByRole('link', { name: 'Zebra story' }).count()).toBe(2);
      const deskArticle = article(page, 'Desk copy');
      await deskArticle.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const dialog = page.getByRole('dialog');
      const form = dialog.getByRole('form', { name: 'Edit copy' });
      await form.getByRole('button', { name: 'More' }).click();
      const key = await form.locator('input[name="idempotencyKey"]').inputValue();
      await chooseBrowserSelect(form.getByRole('combobox', { name: 'New status' }), 'Disposed');
      await form.getByLabel('Location').fill('Friend');
      await form.getByLabel('Note').fill('Loan');
      const requests = observe(page);
      await form.getByRole('button', { name: 'Save' }).click();
      const edited = article(page, 'Loan');
      await edited.waitFor({ timeout: 15_000 });
      expect(requests).toHaveLength(1);
      expect(await copyHistory(edited)).toEqual(['physical', 'disposed']);
      expect(await edited.innerText()).toContain('Friend');
      expect(await edited.innerText()).toContain('Loan');
      await edited.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const editedDialog = page.getByRole('dialog');
      await editedDialog.getByRole('button', { name: 'More' }).click();
      expect(await editedDialog.getByRole('combobox', { name: 'New status' }).innerText()).toBe('Disposed');
      expect(await editedDialog.getByLabel('Location').inputValue()).toBe('Friend');
      expect(await editedDialog.getByLabel('Source').inputValue()).toBe('Shop');
      expect(await editedDialog.getByLabel('Acquired').innerText()).toContain('Mar 3, 2030');
      expect(await editedDialog.getByLabel('Note').inputValue()).toBe('Loan');
      await editedDialog.getByRole('button', { name: 'Cancel' }).click();
      const spareArticle = article(page, 'Spare copy');
      expect(await copyHistory(spareArticle)).toEqual(['physical', 'owned']);
      expect(await spareArticle.innerText()).toContain('Box');
      expect(await spareArticle.innerText()).toContain('Spare copy');
      const patches = calls.filter((call) => call.method === 'PATCH');
      expect(patches).toHaveLength(1);
      expect(patches[0]?.path).toBe(`/v1/copies/${desk.id}`);
      expect(decodedKey(patches[0]!.key)).toBe(key);
      expect(patches[0]?.authorization).toBe(`Bearer ${access}`);
      expect(patches[0]?.body).toEqual({
        revision: 1,
        status: 'disposed',
        location: 'Friend',
        source: 'Shop',
        acquiredOn: '2030-03-03',
        disposedOn: null,
        note: 'Loan',
      });
      expect(copies.find((copy) => copy.id === desk.id)).toMatchObject({
        status: 'disposed',
        location: 'Friend',
        note: 'Loan',
        revision: 2,
      });
      expect(copies.find((copy) => copy.id === spare.id)).toMatchObject({
        status: 'owned',
        location: 'Box',
        note: 'Spare copy',
        revision: 1,
      });

      await spareArticle.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const spareDialog = page.getByRole('dialog');
      await spareDialog.getByRole('button', { name: 'Delete', exact: true }).click();
      await spareDialog.getByRole('alertdialog').waitFor();
      expect(await spareDialog.innerText()).toContain('Delete this copy?');
      await spareDialog.getByRole('alertdialog').getByRole('button', { name: 'Cancel', exact: true }).click();
      await spareDialog.getByRole('alertdialog').waitFor({ state: 'detached' });
      await spareDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
      expect(calls.filter((call) => call.method === 'DELETE')).toHaveLength(0);
      expect(await spareArticle.innerText()).toContain('Spare copy');

      await edited.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const deleteDialog = page.getByRole('dialog');
      await deleteDialog.getByRole('combobox', { name: 'New status' }).waitFor();
      const deleteKey = await deleteDialog.locator('input[name="idempotencyKey"]').inputValue();
      const deleteRequests = observe(page);
      await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click();
      await deleteDialog.getByRole('button', { name: 'Delete this copy', exact: true }).click();
      await edited.waitFor({ state: 'detached', timeout: 15_000 });
      expect(await page.locator('main').getByRole('link', { name: 'Zebra story' }).count()).toBe(1);
      expect(await spareArticle.innerText()).toContain('Spare copy');
      expect(deleteRequests).toHaveLength(1);
      const deletions = calls.filter((call) => call.method === 'DELETE');
      expect(deletions).toHaveLength(1);
      expect(deletions[0]?.path).toBe(`/v1/copies/${desk.id}`);
      expect(deletions[0]?.revision).toBe('2');
      expect(decodedKey(deletions[0]!.key)).toBe(deleteKey);
      expect(deletions[0]?.authorization).toBe(`Bearer ${access}`);
      expect(copies.some((copy) => copy.id === desk.id)).toBe(false);
      expect(copies.find((copy) => copy.id === spare.id)?.note).toBe('Spare copy');
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'a stale revision keeps the edit and explains it',
  async () => {
    copies.length = 0;
    calls.length = 0;
    setSerial(300);
    const shelf = make({
      accountId: 'alice',
      subjectId: edition,
      subject: zebra,
      kind: 'physical',
      status: 'owned',
      location: 'Study',
      source: 'Bookshop',
      acquiredOn: '2030-04-04',
      disposedOn: null,
      note: 'Shelf note',
    });
    copies.push(shelf);
    const { page, access } = await open('/en/library/copies');
    try {
      const card = article(page, 'Shelf note');
      await card.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const conflictDialog = page.getByRole('dialog');
      const form = conflictDialog.getByRole('form', { name: 'Edit copy' });
      await form.getByRole('button', { name: 'More' }).click();
      const key = await form.locator('input[name="idempotencyKey"]').inputValue();
      shelf.revision = 5;
      await form.getByLabel('Location').fill('Hall');
      await form.getByLabel('Note').fill('Moved downstairs');
      await form.getByRole('button', { name: 'Save' }).click();
      const alert = conflictDialog.getByRole('alert');
      await alert.waitFor({ timeout: 15_000 });
      expect(await conflictDialog.getByRole('button', { name: 'Review current Copy' }).isEnabled()).toBe(true);
      expect(await form.getByRole('button', { name: 'Save' }).isEnabled()).toBe(false);
      expect(await form.getByLabel('Location').inputValue()).toBe('Hall');
      expect(await form.getByLabel('Note').inputValue()).toBe('Moved downstairs');
      expect(await form.getByRole('combobox', { name: 'New status' }).innerText()).toBe('Owned');
      expect(await form.getByLabel('Source').inputValue()).toBe('Bookshop');
      expect(await form.getByLabel('Acquired').innerText()).toContain('Apr 4, 2030');
      expect(await card.innerText()).toContain('Shelf note');
      expect(await card.innerText()).toContain('Study');
      const patches = calls.filter((call) => call.method === 'PATCH');
      expect(patches).toHaveLength(1);
      expect(patches[0]?.path).toBe(`/v1/copies/${shelf.id}`);
      expect(patches[0]?.authorization).toBe(`Bearer ${access}`);
      expect(decodedKey(patches[0]!.key)).toBe(key);
      expect(patches[0]?.body).toEqual({
        revision: 1,
        location: 'Hall',
        source: 'Bookshop',
        acquiredOn: '2030-04-04',
        disposedOn: null,
        note: 'Moved downstairs',
      });
      expect(shelf).toMatchObject({ revision: 5, location: 'Study', note: 'Shelf note' });
      expect(copies).toHaveLength(1);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

async function pickDate(page: Page, label: string, iso: string) {
  const wanted = new Date(`${iso}T12:00:00Z`);
  await page.getByRole('button', { name: label }).click();
  const grid = page.getByRole('grid');
  const month = new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const caption = await grid.getAttribute('aria-label');
  const start = new Date('1 ' + caption + ' UTC');
  const months = (wanted.getUTCFullYear() - start.getUTCFullYear()) * 12 + wanted.getUTCMonth() - start.getUTCMonth();
  for (let count = 0; count < Math.abs(months); count++) {
    await grid.locator('button[tabindex="0"]').press(months > 0 ? 'PageDown' : 'PageUp');
  }
  expect(await grid.getAttribute('aria-label')).toBe(month.format(wanted));
  await page
    .getByRole('button', { name: new Intl.DateTimeFormat('en', { dateStyle: 'full', timeZone: 'UTC' }).format(wanted) })
    .click();
}

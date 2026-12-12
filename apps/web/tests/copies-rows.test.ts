import { expect, test } from 'bun:test';
import { article, calls, copies, edition, open, reset } from './library-copies.browser';

const timeout = 300_000;

test(
  'at 390px the reader expands a long note beside the cover and edits a copy with no subject',
  async () => {
    reset();
    const first = copies.find((copy) => copy.subjectId === edition)!;
    first.note = 'First copy\n  ' + 'long-word'.repeat(24);
    const { page } = await open('/en/library/copies', { width: 390, height: 844 });
    try {
      const row = article(page, 'First copy');
      expect(await page.locator('main [data-slot="list-row"]').count()).toBe(2);
      const details = await row.innerText();
      for (const fact of ['Jan 1, 2030', 'Study', 'Bookshop']) expect(details).toContain(fact);
      await row.getByText('Stored kind and status').click();
      expect(await row.locator('details code').allInnerTexts()).toEqual(['physical', 'owned']);

      const metadata = row.locator('[data-content-item-slot="metadata"]');
      const text = await metadata.boundingBox();
      const cover = await row.locator('[data-slot="cover"]').boundingBox();
      const bounds = await row.boundingBox();
      expect(text!.x).toBeGreaterThanOrEqual(cover!.x + cover!.width);
      expect(text!.width).toBeGreaterThanOrEqual(bounds!.width - cover!.width - 64);
      const note = row.getByRole('group', { name: 'Note', exact: true });
      const paragraph = note.getByText('First copy', { exact: false });
      expect(await paragraph.evaluate((node) => node.scrollHeight > node.clientHeight)).toBe(true);
      await note.getByRole('button', { name: 'Read full note' }).click();
      expect(await paragraph.innerText()).toBe(first.note);
      expect(await paragraph.evaluate((node) => node.scrollHeight <= node.clientHeight)).toBe(true);
      expect(await row.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await note.getByRole('button', { name: 'Collapse note' }).click();

      const waiting = article(page, 'Waiting');
      expect(await waiting.locator('a[href*="/subjects/"]').count()).toBe(0);
      expect(await waiting.getByRole('link', { name: 'Open exact copy' }).isVisible()).toBe(true);
      await waiting.getByRole('button', { name: 'More actions' }).click();
      const menu = page.getByRole('dialog');
      await menu.waitFor();
      await menu.getByRole('button', { name: 'Edit copy' }).click();
      const edit = page.getByRole('form', { name: 'Edit copy' });
      await edit.waitFor();
      await edit.getByRole('button', { name: 'Delete', exact: true }).click();
      const confirmation = edit.getByRole('alertdialog', { name: 'Delete this copy?' });
      await confirmation.getByRole('button', { name: 'Cancel' }).click();
      await edit.getByRole('button', { name: 'Cancel' }).click();
      await edit.waitFor({ state: 'detached' });
      expect(await waiting.isVisible()).toBe(true);
      expect(calls.some((call) => call.method === 'DELETE')).toBe(false);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'the row menu opens the existing edit form and saving updates the copy',
  async () => {
    reset();
    const { page, access } = await open('/en/library/copies');
    try {
      const row = article(page, 'First copy');
      await row.getByRole('button', { name: 'More actions' }).click();
      await page.getByRole('menuitem', { name: 'Edit copy' }).click();
      const form = page.getByRole('dialog');
      await form.waitFor();
      await form.getByRole('button', { name: 'More' }).click();
      expect(await form.getByLabel('Location').inputValue()).toBe('Study');
      await form.getByLabel('Location').fill('Hall');
      await form.getByRole('button', { name: 'Save' }).click();
      await form.waitFor({ state: 'detached' });
      expect(await article(page, 'First copy').innerText()).toContain('Hall');
      expect(calls.filter((call) => call.method === 'PATCH')).toHaveLength(1);
      expect(calls.find((call) => call.method === 'PATCH')?.authorization).toBe(`Bearer ${access}`);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'the row primary link opens its subject',
  async () => {
    reset();
    const { page } = await open('/en/library/copies');
    try {
      await article(page, 'First copy').locator('[data-slot="list-row-link"]').click();
      await page.waitForURL((url) => url.pathname.startsWith('/en/subjects/' + edition + '/'));
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

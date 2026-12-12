import { beforeAll, expect, test } from 'bun:test';
import type { Page } from 'playwright';
import { m } from '../src/paraglide/messages.js';
import { renderedDocument } from './support/rendered-document';
import {
  bookId,
  bookPath,
  createSubjectReactionPages,
  subjectPath,
  subjectId,
  session,
  type SubjectReactionState,
} from './support/reaction-pages';

const timeout = 300_000;
const state: SubjectReactionState = { calls: [], counts: {}, own: null };
const { open, reset, signIn } = await createSubjectReactionPages(state);
const primary = '[data-slot="subject-header-actions"]';
const counts = '/v1/subjects/' + subjectId + '/reactions';
const selection = '/v1/subjects/' + subjectId + '/reaction';
// Keep the dev server warm-up out of the subject read budget, including focused runs.
beforeAll(async () => {
  await signIn();
}, timeout);
const like = (total: number) => `${m.reaction_like()} ${total}`;

async function visibleCounts(page: Page) {
  const rail = page.locator(primary);
  const group = rail.locator('[data-slot="reactions"]');
  await group.waitFor({ state: 'visible' });
  return group;
}

function expectReactionReads(access?: string) {
  const reads = state.calls.filter(({ path }) => path === counts || path === selection);
  expect(
    state.calls.filter(
      ({ path, authorization }) =>
        authorization !== null && (path === '/v1/pages:read' || path === `/v1/subjects/${subjectId}`),
    ),
  ).toHaveLength(0);
  expect(reads.map(({ method, path, authorization }) => ({ method, path, authorization }))).toEqual([
    { method: 'GET', path: counts, authorization: null },
    ...(access ? [{ method: 'GET', path: selection, authorization: `Bearer ${access}` }] : []),
  ]);
}

test(
  'a signed-in reader sees the stored selection without sending a change',
  async () => {
    reset(undefined, 'insightful');
    const { page, access } = await open(subjectPath);
    try {
      const group = await visibleCounts(page);
      const stored = group.getByRole('img', { name: `${m.reaction_insightful()} 4`, exact: true });
      const other = group.getByRole('img', { name: like(6), exact: true });
      await stored.and(page.locator('[data-pressed="true"]')).waitFor();
      expect(await other.getAttribute('data-pressed')).toBe('false');
      await other.click();
      expect(await stored.getAttribute('data-pressed')).toBe('true');
      expect(await other.getAttribute('data-pressed')).toBe('false');
      expectReactionReads(access);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'anonymous and unhydrated visits disclose only the public counts, even with a session cookie',
  async () => {
    for (const options of [{ signedIn: false }, { javaScript: false }]) {
      reset(undefined, 'like');
      const { page } = await open(subjectPath, options);
      try {
        const group = await visibleCounts(page);
        expect(await group.getByRole('img').count()).toBe(5);
        expect(await group.getByRole('img', { name: like(6), exact: true }).getAttribute('data-pressed')).toBe('false');
        expect(await group.locator('button,a,[data-pressed="true"]').count()).toBe(0);
        expectReactionReads();
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

test(
  'a session cookie cannot change public server-rendered reading actions or disclose private reaction data',
  async () => {
    const auth = await signIn();
    reset(undefined, 'like');
    const anonymous = await fetch(`${auth.origin}${subjectPath}`);
    const signedIn = await fetch(`${auth.origin}${subjectPath}`, { headers: { cookie: `${session}=${auth.session}` } });
    const actions: string[] = [];
    for (const response of [anonymous, signedIn]) {
      expect(response.status).toBe(200);
      const html = await response.text();
      expect(html).not.toContain(auth.access);
      const rail = renderedDocument(html).querySelector(primary)!;
      expect(rail.querySelector('[data-slot="reactions"] [role="img"]')).not.toBeNull();
      expect(rail.querySelector('[data-slot="reactions"] [data-pressed="true"]')).toBeNull();
      actions.push(rail.outerHTML);
    }
    expect(actions[1]).toBe(actions[0]);
    expect(state.calls.filter((call) => call.path === selection || call.authorization !== null)).toHaveLength(0);
  },
  timeout,
);

test(
  'a guest can share or report a book without loading reactions or seeing private actions',
  async () => {
    reset();
    const { page } = await open(bookPath, { signedIn: false });
    try {
      const rail = page.locator('[data-slot="subject-primary-actions"]');
      expect(await rail.locator('[data-slot="reactions"]').count()).toBe(0);
      expect(await rail.getByRole('button', { name: m.report_action(), exact: true }).count()).toBe(0);
      expect(await rail.getByRole('button', { name: m.report_more(), exact: true }).count()).toBe(0);
      await page
        .locator('[data-slot="book-more-actions"]')
        .getByRole('button', { name: m.report_more(), exact: true })
        .click();
      await page.getByRole('menuitem', { name: m.report_copy(), exact: true }).waitFor();
      await page.getByRole('menuitem', { name: m.book_share_open(), exact: true }).waitFor();
      expect(await page.getByRole('menuitem', { name: m.footprint_add(), exact: true }).count()).toBe(0);
      await page.getByRole('menuitem', { name: m.report_action(), exact: true }).click();
      const dialog = page.getByRole('dialog', { name: m.report_title(), exact: true });
      await dialog.getByRole('radio', { name: m.report_spam(), exact: true }).click();
      const submit = dialog.getByRole('button', { name: m.report_submit(), exact: true });
      expect(await submit.isDisabled()).toBe(true);
      await dialog.getByRole('button', { name: 'Verify test challenge', exact: true }).click();
      await submit.click();
      await dialog.getByRole('status', { name: m.report_success(), exact: true }).waitFor();
      const reports = state.calls.filter((call) => call.method === 'POST' && call.path === '/v1/reports');
      expect(reports).toHaveLength(1);
      expect(reports[0]!.authorization).toBeNull();
      expect(reports[0]!.key).toBeTruthy();
      expect(reports[0]!.body).toEqual({
        target: { kind: 'subject', id: bookId },
        reason: 'spam',
        botToken: expect.stringMatching(/^token-/),
      });
      expect(state.calls.filter(({ path }) => path.startsWith(`/v1/subjects/${bookId}/reaction`))).toHaveLength(0);
    } finally {
      await page.context().close();
    }
  },
  timeout,
);

test(
  'reading a subject costs one counts read, plus one own-reaction read when signed in, at 1, 10 and 100 reactions',
  async () => {
    const auth = await signIn();
    for (const total of [1, 10, 100]) {
      reset({ like: total });
      const signedOut = await fetch(`${auth.origin}${subjectPath}`);
      expect(signedOut.status).toBe(200);
      const rail = renderedDocument(await signedOut.text()).querySelector(primary)!;
      expect(rail.querySelector('[data-slot="reactions"] [role="img"]')?.getAttribute('aria-label')).toBe(like(total));
      expectReactionReads();
      reset({ like: total }, 'like');
      const { page, access } = await open(subjectPath);
      try {
        const group = await visibleCounts(page);
        await group
          .getByRole('img', { name: like(total), exact: true })
          .and(page.locator('[data-pressed="true"]'))
          .waitFor();
        expectReactionReads(access);
      } finally {
        await page.context().close();
      }
    }
  },
  timeout,
);

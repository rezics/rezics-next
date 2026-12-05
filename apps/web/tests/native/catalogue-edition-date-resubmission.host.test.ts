import { expect } from 'bun:test';
import { expect as ui } from 'playwright/test';
import { GLOBAL_CONTEXT } from '../../../../services/kernel/src/semantic/definitions.ts';
import { m } from '../../src/paraglide/messages.js';
import { startCatalogueFactsFixture, type CatalogueFactsStatement } from './catalogue-facts-fixture.ts';
import { nativeTest } from './lifecycle.ts';
import type { NativeWebStack } from './stack.ts';

const property = 'schema:datePublished';
const citation = 'https://archive.example/edition?leaf=24#date';
const date = (year: number) => ({
  time: `+${year}-04-06T00:00:00Z`,
  precision: 11,
  calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
});

type Candidate = {
  id: string;
  revision: number;
  head: number | null;
  decision: string | null;
  statement: CatalogueFactsStatement;
};

async function responseJson<T>(response: Response, status: number, action: string): Promise<T> {
  const text = await response.text();
  expect(response.status, `${action}: ${text}`).toBe(status);
  return JSON.parse(text) as T;
}

async function command<T>(
  stack: NativeWebStack,
  path: string,
  body: unknown,
  persona: 'alice' | 'bob' | 'governor',
  status: number,
): Promise<T> {
  return responseJson<T>(
    await stack.kernel(
      path,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
        body: JSON.stringify(body),
      },
      persona,
    ),
    status,
    `POST ${path} as ${persona}`,
  );
}

function dateProposal(year: number, source: string) {
  return {
    statement: {
      property: { id: property },
      value: { type: 'value', content: date(year) },
      references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: source } }] }],
    },
  };
}

function citationGroups(statement: CatalogueFactsStatement) {
  return statement.references.map(({ parts }) =>
    parts.map(({ property, value }) => ({ property: property.id, value })),
  );
}

nativeTest(
  'X10 reopens a rejected Edition date and resubmits its citation after the selected date changes',
  900_000,
  async () => {
    const fixture = await startCatalogueFactsFixture('bf:Instance', { signInFromChanges: true });
    const { stack } = fixture;
    try {
      const edition = await fixture.current();
      const subjectPath = `/v1/subjects/${edition.id}`;
      const candidatePath = `${subjectPath}/candidates`;
      const selectedDates = async () =>
        ((await fixture.current()).statements[property] ?? []).filter(
          ({ rank }) => rank === 'normal' || rank === 'preferred',
        );
      const query = new URLSearchParams({ property, context: GLOBAL_CONTEXT, limit: '20' });
      const list = async () =>
        responseJson<{ candidates: Candidate[]; adoption?: { head: number | null } }>(
          await stack.kernel(`${candidatePath}?${query}`, {}, 'alice'),
          200,
          'read current Edition date candidates as Alice',
        );
      const traffic = async () => {
        await stack.refreshKernelRequests();
        return stack
          .kernelRequests()
          .filter(
            (request) =>
              !request.fixtureRequest &&
              request.method === 'POST' &&
              new URL(request.url, stack.kernelOrigin).pathname === candidatePath,
          );
      };

      const bob = await stack.authPersona('bob');
      await command(
        stack,
        '/v1/grants',
        {
          resource: { route: 0, id: GLOBAL_CONTEXT },
          subject: { kind: 'account', id: bob.accountId },
          actions: ['context:accept', 'context:adopt'],
          valid: '(,)',
        },
        'governor',
        201,
      );

      const first = await command<{ candidate: string; revision: number }>(
        stack,
        candidatePath,
        dateProposal(1945, citation),
        'alice',
        201,
      );
      const rejection = await command<{ revision: number }>(
        stack,
        `${candidatePath}/${first.candidate}:reject`,
        { context: GLOBAL_CONTEXT, expected_head: null },
        'bob',
        200,
      );
      const original = (await list()).candidates.find(({ id }) => id === first.candidate)!;
      expect(original).toMatchObject({
        id: first.candidate,
        revision: first.revision,
        decision: 'rejected',
        statement: { value: { type: 'value', content: date(1945) } },
      });
      expect(original.head).not.toBeNull();
      expect(citationGroups(original.statement)).toEqual([
        [{ property: 'schema:url', value: { type: 'value', content: citation } }],
      ]);
      expect(edition.statements[property]).toHaveLength(1);

      const lifecycle = await responseJson<{
        subject: string;
        state: string;
        candidate: string;
        actions: { state: string; operations: string[] };
      }>(
        await stack.kernel(
          `${candidatePath}/${first.candidate}/lifecycle?${new URLSearchParams({ property })}`,
          {},
          'alice',
        ),
        200,
        'read exact rejected candidate authority as Alice',
      );
      expect(lifecycle).toMatchObject({ subject: edition.id, state: 'available', candidate: first.candidate });
      expect(lifecycle.actions).toEqual({ state: 'available', operations: ['delete'] });

      const page = fixture.alice.continueOnPage();
      await fixture.auth.settlePageApp();
      page.setDefaultTimeout(60_000);
      const editionPath = fixture.path.slice(0, -'/edit'.length);
      const response = await page.goto(new URL(`${editionPath}/changes`, stack.web).href, {
        waitUntil: 'domcontentloaded',
      });
      expect(response?.status()).toBe(200);
      await page.locator('html[data-hydrated]').waitFor({ state: 'attached', timeout: 120_000 });
      await ui(page.getByRole('heading', { name: m.changes_title(), exact: true })).toBeVisible();
      await page.getByRole('button', { name: new RegExp(`^Revision ${rejection.revision}(?!\\d)`) }).click();
      await ui(page.getByText(m.changes_rejected_detail(), { exact: true })).toBeVisible();
      await page.getByRole('link', { name: m.changes_review_current(), exact: true }).click();
      await ui(page.getByRole('heading', { name: m.facts_title(), exact: true })).toBeVisible();
      const reviewAddress = new URL(page.url());
      expect(reviewAddress.pathname).toBe(fixture.path);
      expect(reviewAddress.searchParams.get('reviewProperty')).toBe(property);
      expect(reviewAddress.searchParams.get('candidate')).toBe(first.candidate);
      expect(reviewAddress.searchParams.get('context')).toBe(GLOBAL_CONTEXT);
      const originalReview = page.locator('[data-candidate-panel="proposed"]');
      await ui(originalReview).toContainText(m.candidate_rejected_state());
      await page.getByRole('button', { name: m.correction_title(), exact: true }).click();

      const field = page.getByRole('region', { name: 'publication date', exact: true });
      const year = field.getByRole('textbox', { name: m.correction_year(), exact: true });
      const source = field.getByRole('textbox', { name: m.correction_url(), exact: true });
      await ui(year).toHaveValue(/^\+?1945$/);
      await ui(source).toHaveValue(citation);
      await year.fill('1948');
      const review = page.getByRole('button', { name: m.facts_review(), exact: true });
      const submit = page.getByRole('button', { name: m.facts_submit(), exact: true });
      const comparison = page.getByRole('region', { name: m.facts_review_title(), exact: true });
      const selectedNow = comparison.getByRole('region', { name: m.facts_review_current(), exact: true });
      await review.click();
      await ui(selectedNow).toContainText('1946');
      await ui(submit).toBeEnabled();
      expect(await traffic()).toHaveLength(0);

      const alternate = await command<{ candidate: string }>(
        stack,
        candidatePath,
        dateProposal(1953, 'https://example.org/reviewer/edition-date'),
        'alice',
        201,
      );
      await command(
        stack,
        `${candidatePath}/${alternate.candidate}:accept`,
        { context: GLOBAL_CONTEXT, expected_head: null },
        'bob',
        200,
      );
      await command(
        stack,
        `${subjectPath}:adopt`,
        {
          context: GLOBAL_CONTEXT,
          property,
          mode: 'replace',
          selection: [{ candidate: alternate.candidate, rank: 'normal' }],
          expected_head: (await list()).adoption?.head ?? null,
        },
        'bob',
        200,
      );
      const selected = await selectedDates();
      expect(selected).toEqual([
        expect.objectContaining({ id: alternate.candidate, value: { type: 'value', content: date(1953) } }),
      ]);

      await submit.click();
      await ui(comparison.getByText(m.facts_review_stale(), { exact: true })).toBeVisible();
      await ui(selectedNow).toContainText('1953');
      await ui(year).toHaveValue(/^\+?1948$/);
      await ui(source).toHaveValue(citation);
      await ui(submit).toBeDisabled();
      expect(await traffic()).toHaveLength(0);
      const beforeProposal = new Set((await list()).candidates.map(({ id }) => id));

      await review.click();
      await ui(submit).toBeEnabled();
      await submit.click();
      const results = page.getByRole('region', { name: m.facts_result_board(), exact: true });
      await ui(results).toBeVisible();
      const posts = await traffic();
      expect(posts).toHaveLength(1);
      expect(posts[0]!.idempotencyKey).toMatch(/^"[0-9a-f-]+"$/i);
      expect(posts[0]!.responseStatus).toBe(201);
      const proposed = results.getByRole('heading', { name: m.facts_result_proposed(), exact: true }).locator('..');
      await ui(proposed.getByRole('listitem').filter({ hasText: 'publication date' })).toBeVisible();

      const { candidates } = await list();
      const newProposal = candidates.filter(({ id }) => !beforeProposal.has(id));
      expect(newProposal).toHaveLength(1);
      expect(newProposal[0]).toMatchObject({
        decision: null,
        head: null,
        statement: { value: { type: 'value', content: date(1948) } },
      });
      expect(citationGroups(newProposal[0]!.statement)).toEqual(citationGroups(original.statement));
      expect(candidates.find(({ id }) => id === first.candidate)).toEqual(original);
      expect(await selectedDates()).toEqual(selected);
    } finally {
      await fixture.close();
    }
  },
);

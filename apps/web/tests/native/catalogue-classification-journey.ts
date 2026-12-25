import { expect } from 'bun:test';
import type { Locator, Page } from 'playwright';
import { expect as ui } from 'playwright/test';
import { candidateContext, type Candidate } from '../../src/subject/candidates.ts';
import { subjectHref } from '../../src/subject/subject-href.ts';
import { chooseBrowserSelect } from '../support/browser-select.ts';
import type { NativeClassificationFixture, NativeClassificationSubject } from './catalogue-classification-fixture.ts';
import { hydrate, readPublicStatements, readSlotCandidates } from './catalogue-relations-fixture.ts';
import type { NativeWebStack } from './stack.ts';

export async function createClassificationSubject(
  stack: NativeWebStack,
  type: string,
  editor: string,
): Promise<NativeClassificationSubject> {
  const label = `Native ${editor} classification ${crypto.randomUUID().slice(0, 8)}`;
  const created = await stack.kernel(
    '/v1/subjects',
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) },
      body: JSON.stringify({ type, labels: { en: label } }),
    },
    'editor',
  );
  expect(created.status).toBe(201);
  const { subject } = (await created.json()) as { subject: { id: string } };
  const read = await stack.kernel(`/v1/subjects/${subject.id}`);
  expect(read.status).toBe(200);
  expect(await read.json()).toMatchObject({ subject: { id: subject.id, type, labels: { en: label } } });
  return { id: subject.id, type, label, path: `${subjectHref({ id: subject.id, label }, 'en').href}/${editor}` };
}

export async function openClassificationEditor(
  fixture: NativeClassificationFixture,
  subject: NativeClassificationSubject,
  task?: string,
) {
  const page = await fixture.alice.context.newPage();
  page.setDefaultTimeout(60_000);
  const response = await page.goto(new URL(subject.path, fixture.stack.web).href, { waitUntil: 'domcontentloaded' });
  expect(response?.status()).toBe(200);
  await hydrate(page);
  if (task) await page.locator('summary').filter({ hasText: new RegExp(`^${task}$`) }).click();
  return page;
}

export async function editClassification(
  page: Page,
  property: string,
  name: string,
  concept: NativeClassificationSubject,
  opener = 'Edit this field',
) {
  const field = page.locator(`[data-classification-property="${property}"]`);
  await field.getByRole('button', { name: opener, exact: true }).click();
  await field.getByRole('combobox', { name, exact: true }).fill(concept.label);
  await page.getByRole('option', { name: concept.label }).click();
  return field;
}

export async function citeClassification(field: Locator, url: string, language?: string) {
  await field.getByRole('button', { name: 'Add citation', exact: true }).click();
  const citation = field.getByRole('group', { name: 'Citations 1', exact: true });
  const part = citation.getByRole('combobox', { name: 'Add citation part', exact: true });
  const add = citation.getByRole('button', { name: 'Add', exact: true });
  await chooseBrowserSelect(part, 'URL');
  await add.click();
  await citation.getByRole('textbox', { name: 'URL', exact: true }).fill(url);
  if (language) {
    await chooseBrowserSelect(part, 'language');
    await add.click();
    await citation.getByRole('textbox', { name: 'Value', exact: true }).fill(language);
  }
}

export async function copyClassificationCitation(source: Locator, target: RegExp) {
  await source.getByRole('button', { name: 'Reuse this reference · Citations 1', exact: true }).click();
  const reuse = source.page().locator('[data-fact-reuse]');
  await reuse.getByRole('checkbox', { name: target }).click();
  await reuse.getByRole('button', { name: 'Copy onto selected drafts', exact: true }).click();
}

export async function submitClassifications(scope: Locator, count: number) {
  await scope.getByRole('button', { name: 'Submit changes', exact: true }).click();
  const fields = scope.locator('[data-classification-property]');
  await ui(fields.getByRole('button', { name: 'Review this proposal', exact: true })).toHaveCount(count);
}

export async function candidatePosts(stack: NativeWebStack, id: string) {
  await stack.syncKernelRequests();
  return stack.kernelRequests().filter((request) => {
    if (request.fixtureRequest || request.method !== 'POST') return false;
    return new URL(request.url, stack.kernelOrigin).pathname === `/v1/subjects/${id}/candidates`;
  });
}

type Proposal = {
  property: { id: string };
  value: { content: string };
  references: { parts: { property: { id: string }; value: { content: string } }[] }[];
};

export async function classificationProposals(stack: NativeWebStack, id: string, count: number) {
  const posts = await candidatePosts(stack, id);
  expect(posts).toHaveLength(count);
  expect(new Set(posts.map((request) => request.idempotencyKey)).size).toBe(count);
  const proposals = new Map<string, Proposal>();
  for (const post of posts) {
    expect(post.responseStatus).toBe(201);
    expect(post.idempotencyKey).toBeTruthy();
    const { statement } = JSON.parse(post.body!) as { statement: Proposal };
    proposals.set(statement.property.id, statement);
  }
  expect(proposals.size).toBe(count);
  return proposals;
}

async function confirm(review: Locator, action: string) {
  await review.getByRole('button', { name: action, exact: true }).click();
  const region = review.getByRole('region', { name: `Confirm: ${action}`, exact: true });
  await region.getByRole('button', { name: action, exact: true }).click();
}

async function classificationCandidates(stack: NativeWebStack, id: string, property: string, target: string) {
  // Genre and keyword decisions are scoped to one concept. Game platforms compete across the field.
  if (property !== 'schema:gamePlatform') return readSlotCandidates(stack, id, { property, target });
  const query = new URLSearchParams({ property, context: candidateContext, limit: '20' });
  const response = await stack.kernel(`/v1/subjects/${id}/candidates?${query}`, {}, 'alice');
  expect(response.status).toBe(200);
  return ((await response.json()) as { candidates: Candidate[] }).candidates;
}

export async function acceptAndSelect(
  fixture: NativeClassificationFixture,
  subject: NativeClassificationSubject,
  field: Locator,
  property: 'schema:gamePlatform' | 'schema:genre' | 'schema:keywords',
  readSelection?: () => Promise<void>,
) {
  const { stack, concept } = fixture;
  const listed = await classificationCandidates(stack, subject.id, property, concept.id);
  expect(listed).toHaveLength(1);
  const candidate = listed[0]!;
  expect(candidate.decision).toBeNull();
  expect(candidate.statement.value).toMatchObject({ content: concept.id });
  expect(candidate.statement.references.length).toBeGreaterThan(0);
  expect(await readPublicStatements(stack, subject.id, property)).toEqual([]);

  await field.getByRole('button', { name: 'Review this proposal', exact: true }).click();
  const page = field.page();
  const review = page
    .getByRole('region', { name: 'Proposals', exact: true })
    .filter({ has: page.locator('[data-candidate-panel="proposed"]') });
  await confirm(review, 'Accept suggestion');
  await review.getByRole('status').getByRole('button', { name: 'Reload current values', exact: true }).click();
  const include = review.locator(`#include-${candidate.id}`);
  await ui(include).toBeEnabled();
  const accepted = await classificationCandidates(stack, subject.id, property, concept.id);
  expect(accepted).toMatchObject([{ id: candidate.id, decision: 'accepted' }]);
  expect(await readPublicStatements(stack, subject.id, property)).toEqual([]);
  if (!(await include.isChecked())) await include.click();
  await confirm(review, 'Select for public subject');
  if (readSelection) {
    await readSelection();
  } else {
    await ui(review.getByRole('status').getByRole('link', { name: 'View public subject' })).toHaveAttribute(
      'href',
      new RegExp(`^/en/subjects/${subject.id}(/|$)`),
    );
    await review.getByRole('status').getByRole('button', { name: 'Reload current values', exact: true }).click();
    await ui(review.locator('[data-candidate-panel="current"]')).toContainText(concept.label);
  }
  const selected = await readPublicStatements(stack, subject.id, property);
  expect(selected).toHaveLength(1);
  expect(selected[0]).toMatchObject({ id: candidate.id, value: { content: concept.id } });
}

export async function readClassificationResults(scope: Locator, selected: string, proposed: string) {
  const results = scope.getByRole('region', { name: 'Field results', exact: true });
  const fields = (name: string) =>
    results.getByRole('heading', { name, exact: true }).locator('..').getByRole('listitem');
  for (const [group, label] of [
    ['Selected', selected],
    ['Submitted', proposed],
  ] as const) {
    const rows = fields(group);
    await ui(rows).toHaveCount(1);
    await ui(rows).toContainText(label);
    await ui(rows.getByRole('link', { name: /Proposal status/ })).toHaveAttribute('href', /\/changes\?revision=\d+$/);
  }
}

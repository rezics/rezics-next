import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { click, host, m, mountedSuite, render, text, tick } from './owned-application-review-fixture';
import { afterEach, expect, test } from 'bun:test';
import { ConnectApproval } from '../src/connect-approval';
import { connectClaimMessages } from '../src/connect-claim-messages';
import { ConnectRequest } from '../src/connect-request';
import { parseConnectReview, type ConnectReview } from '../src/connect-review';
import { sharingMessages } from '../src/sharing-messages';

mountedSuite();
const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

const t = connectClaimMessages('en');
const email = 'reader@example.test';
const profile = { name: 'ليلى <reader>', preferred_username: 'leila-reads' };
const subject_id = '6abc226c-994e-4ff0-896c-3f5dc895ecd2';
const edition = { subject_id, title: 'كتاب <reader>', subject_type: 'bf:Instance', state: 'in-progress' } as const;
const readingLabel = sharingMessages('en').reading_status;
const review = {
  client_id: 'app-224d88ef-8a7c-4582-bfe7-66a0771bc511',
  account_id: 'sample-account',
  name: 'Reading companion',
  organization: null,
  email,
  redirect_uri: 'https://reader.example.com/auth/callback',
  testing: false,
  publication: {
    homepage: 'https://reader.example.com/',
    privacy: 'https://reader.example.com/privacy',
    support: 'https://reader.example.com/help',
    listed: true,
  },
  connected: true,
  until: 2_000_000_000,
  review: 'r'.repeat(43),
  claims: { profile, email: { email, email_verified: false } },
} satisfies ConnectReview;

function query(scope: string) {
  return (
    '?' +
    new URLSearchParams({
      client_id: review.client_id,
      redirect_uri: review.redirect_uri,
      scope,
      response_type: 'code',
      state: 's'.repeat(32),
      nonce: 'n'.repeat(32),
      code_challenge: 'a'.repeat(43),
      code_challenge_method: 'S256',
    })
  );
}

function checkbox(label: string) {
  const field = [...host.querySelectorAll('label')]
    .find((node) => node.textContent === label)!
    .closest('[role=group]')!;
  return field.querySelector<HTMLElement>('[role=checkbox]')!;
}

async function open(
  scope: string,
  claims: ConnectReview['claims'],
  { reading, wait }: { reading?: ConnectReview['reading']; wait?: Promise<Response> } = {},
) {
  const search = query(scope) + (reading ? '&subject_id=' + reading.subject_id : '');
  const decisions: unknown[] = [];
  globalThis.fetch = (async (path, init) => {
    const input = JSON.parse(String(init?.body));
    if (path === '/connect/review' && input.query === search) return Response.json({ ...review, claims, reading });
    if (path !== '/connect/decision') throw new Error('Unexpected request');
    decisions.push(input);
    return wait ?? new Response(null, { status: 409 });
  }) as typeof fetch;
  await render(<ConnectRequest query={search} />);
  return { decisions, expected: { query: search, until: review.until, review: review.review } };
}

test('a returning user can share only the email, review again without remembered choices and decline without sharing', async () => {
  const { decisions, expected } = await open('email openid profile', review.claims);
  expect(text()).toContain(profile.name);
  expect(text()).toContain(profile.preferred_username);
  expect(text()).toContain(t.unverified);
  expect(text()).toContain(t.replace);
  expect(host.querySelector('a[href="/sharing"]')).not.toBeNull();
  expect(checkbox(t.profile).getAttribute('aria-checked')).toBe('false');
  expect(checkbox(m.auth_login_email()).getAttribute('aria-checked')).toBe('false');
  await tick(() => checkbox(m.auth_login_email()).click());
  await click(t.share);
  expect(decisions).toEqual([{ ...expected, allow: true, claims: ['email'] }]);
  expect(text()).toContain(m.auth_consent_stale_review());
  expect(text()).not.toContain(profile.name);
  await click(m.auth_login_retry());
  await click(t.only);
  expect(decisions[1]).toEqual({ ...expected, allow: true, claims: [] });
  await click(m.auth_login_retry());
  await tick(() => checkbox(t.profile).click());
  expect(checkbox(t.profile).getAttribute('aria-checked')).toBe('true');
  await click(m.auth_consent_decline());
  expect(decisions[2]).toEqual({ ...expected, allow: false, claims: [] });
  expect(decisions).toHaveLength(3);
});

test('plain sign-in discloses that earlier access continues and offers no optional choices', async () => {
  const { decisions, expected } = await open('openid', {});
  expect(text()).toContain(t.plain);
  expect(text()).not.toContain(t.replace);
  expect(host.querySelector('[role=checkbox]')).toBeNull();
  await click(m.auth_home_sign_in());
  expect(decisions).toEqual([{ ...expected, allow: true, claims: [] }]);
});

test('an edition preview separates the local title from the shared snapshot and submits only the selected scope', async () => {
  const { decisions, expected } = await open(
    'reading_status openid email',
    { reading_status: edition, email: review.claims.email },
    { reading: { subject_id, step_up: false } },
  );
  for (const value of [
    t.localTitle,
    edition.title,
    t.edition,
    edition.subject_type,
    subject_id,
    edition.state,
    t.snapshot,
  ])
    expect(text()).toContain(value);
  expect(host.querySelector('details')?.open).toBe(false);
  expect(host.querySelector('details')?.textContent).toContain(subject_id);
  expect(text()).not.toContain(t.verifyPreview);
  expect(checkbox(readingLabel).getAttribute('aria-checked')).toBe('false');
  await tick(() => checkbox(readingLabel).click());
  await click(t.share);
  expect(decisions).toEqual([{ ...expected, allow: true, claims: ['reading_status'] }]);
});

test('private preview verification is optional and returns to the original authorization request', async () => {
  const { decisions, expected } = await open(
    'openid reading_status',
    { reading_status: null },
    { reading: { subject_id, step_up: true } },
  );
  expect(text()).toContain(shortenIdentifier(subject_id));
  const link = host.querySelector('a[href^="/step-up?"]')!;
  expect(link.textContent).toBe(t.verifyPreview);
  expect(link.getAttribute('href')).toBe(
    '/step-up?reading=1&return_to=' + encodeURIComponent('/connect/authorize' + expected.query),
  );
  expect(link.getAttribute('referrerpolicy')).toBe('no-referrer');
  await tick(() => checkbox(readingLabel).click());
  expect(checkbox(readingLabel).getAttribute('aria-checked')).toBe('false');
  await click(t.only);
  await click(m.auth_login_retry());
  await click(m.auth_consent_decline());
  expect(decisions).toEqual([
    { ...expected, allow: true, claims: [] },
    { ...expected, allow: false, claims: [] },
  ]);
});

test('the review binds a single requested book even when no status is available', () => {
  const other = 'ce46fc79-f191-4310-ac80-08dd75800692';
  const reading = { subject_id, step_up: false };
  const book = { ...edition, subject_type: 'schema:Book' };
  const value = { ...review, reading, claims: { reading_status: book } };
  const unavailable = { ...value, claims: { reading_status: null } };
  const scope = query('openid reading_status');
  const search = scope + '&subject_id=' + subject_id;
  expect(parseConnectReview(value, search).claims.reading_status).toEqual(book);
  expect(parseConnectReview(unavailable, search).claims.reading_status).toBeNull();
  for (const rejected of [
    { ...review, claims: value.claims },
    { ...value, claims: {} },
    { ...unavailable, reading: { ...reading, subject_id: other } },
    { ...value, reading: { ...reading, title: book.title } },
    { ...value, reading: { ...reading, step_up: true } },
    { ...value, claims: { reading_status: { ...book, subject_id: other } } },
    { ...value, claims: { reading_status: { ...book, notes: 'private' } } },
  ])
    expect(() => parseConnectReview(rejected, search)).toThrow();
  for (const invalid of [scope, search + '&subject_id=' + subject_id, search + '&extra=1'])
    expect(() => parseConnectReview(value, invalid)).toThrow();
  const uppercase = subject_id.toUpperCase();
  expect(() =>
    parseConnectReview(
      { ...unavailable, reading: { ...reading, subject_id: uppercase } },
      scope + '&subject_id=' + uppercase,
    ),
  ).toThrow();
  expect(() => parseConnectReview(review, query('openid profile email') + '&subject_id=' + subject_id)).toThrow();
});

test('an organization test client identifies its publisher separately from the member signing in', async () => {
  const organization = { organization_id: '6a5b9812-eafa-44ba-91c4-7b8e95d971ab', handle: 'reader-studio' };
  const search = query('openid');
  const client = { ...review, claims: {}, testing: true, publication: null };
  const show = (value: unknown) =>
    render(
      <ConnectApproval review={parseConnectReview(value, search)} login="/login" busy={false} decide={() => {}} />,
    );
  await show({ ...client, organization });
  const website = new URL(import.meta.env.PUBLIC_ORIGIN ?? 'https://rezics.com').origin;
  const link = host.querySelector<HTMLAnchorElement>(`a[href="${website}/en/@reader-studio"]`)!;
  expect(link.textContent).toContain('@reader-studio');
  expect(link.getAttribute('referrerpolicy')).toBe('no-referrer');
  expect(link.relList.contains('noreferrer')).toBe(true);
  expect(host.innerHTML).not.toContain(organization.organization_id);
  expect(text()).toContain(email);
  expect(text()).toContain(t.organizationTest);
  expect(text()).not.toContain(t.test);
  await show(client);
  expect(text()).toContain(t.test);
  expect(text()).not.toContain(t.organizationTest);
  expect(text()).not.toContain('@reader-studio');
  for (const invalid of [undefined, { ...organization, handle: 'bad?query' }, { ...organization, email }])
    expect(() => parseConnectReview({ ...client, organization: invalid }, search)).toThrow();
});

test('an unavailable claim cannot be selected and a cached return cannot disclose the preview or replay approval', async () => {
  const delayed = Promise.withResolvers<Response>();
  const { decisions, expected } = await open(
    'openid profile email',
    { ...review.claims, profile: null },
    { wait: delayed.promise },
  );
  expect(text()).toContain(m.auth_consent_not_available());
  await tick(() => checkbox(t.profile).click());
  await tick(() => checkbox(m.auth_login_email()).click());
  await click(t.share);
  await tick(() => {
    window.dispatchEvent(new Event('pagehide'));
    expect(text()).not.toContain(email);
  });
  const show = new Event('pageshow');
  Object.defineProperty(show, 'persisted', { value: true });
  await tick(() => {
    window.dispatchEvent(show);
  });
  await tick(() => delayed.resolve(new Response(null, { status: 409 })));
  expect(text()).toContain(m.auth_consent_history_unknown());
  expect(text()).not.toContain(email);
  expect(host.querySelector('a[href="/sharing"]')).not.toBeNull();
  expect(decisions).toEqual([{ ...expected, allow: true, claims: ['email'] }]);
});

test('a preview must exactly match the requested scopes and the signed-in email', () => {
  const search = query('profile email openid');
  expect(parseConnectReview(review, search).claims).toEqual(review.claims);
  for (const claims of [
    undefined,
    { profile },
    { ...review.claims, other: null },
    { profile, email: { email: 'other@example.test', email_verified: true } },
    { profile, email: { email, email_verified: 'false' } },
    { ...review.claims, profile: { ...profile, name: 'invalid\u202ename' } },
  ])
    expect(() => parseConnectReview({ ...review, claims }, search)).toThrow();
  for (const scope of ['openid profile', 'profile email', 'openid profile email email'])
    expect(() => parseConnectReview(review, query(scope))).toThrow();
});

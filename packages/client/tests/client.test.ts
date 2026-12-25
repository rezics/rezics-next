import { expect, expectTypeOf, test } from 'bun:test';
import { json, recordingClient } from './recording-client.ts';
import {
  withPlatformClosedRecognition,
  reviewedPersonRequests,
  identityOperationLocation,
  identityOperationId,
  isReviewedPersonEndpoint,
  isReviewedPersonSource,
  reviewedPersonMergeInput,
  type ReviewedPersonMerge,
  SESSION_HEADER,
  type KernelClient,
  type HostedPublicationActivationProgress,
  type AccountAvatar,
  type AccountProfile,
  type AccountProfileResponse,
  type KernelSubjectsClient,
  type ManagedAccountOrganization,
  type ManagedAccountResponsibility,
  type ManagedAccountsPage,
  type NoticeInboxItem,
  type NoticeInboxPage,
  type SubjectRead,
  type SubjectPageResponse,
  type SubjectIdentityOperation,
  type SubjectIdentityOperationAdmission,
  type SubjectIdentityOperationRead,
  type UnreadNoticeSummary,
} from '../src/index.ts';

const ORIGIN = 'https://kernel.test';
const ID = '019a1b2c-3d4e-7f00-8a00-000000000001';
const subject = {
  id: ID,
  type: 'schema:Book',
  revision: 1,
  release: 'bundled',
  context: '019a1b2c-3d4e-7f00-8a00-000000000002',
  resolution: {},
  relationCounts: {},
  sourceRecords: [],
  labels: { en: '1984' },
  descriptions: { en: '2024-01-01' },
  aliases: {},
  statements: {},
};

test('an asynchronous reader can return the client before requesting subject previews', async () => {
  const { client, sent } = recordingClient();
  const reader = withPlatformClosedRecognition(client);
  // Fail immediately if Eden invents a then route. Awaiting one would never settle.
  expect(Reflect.get(reader, 'then')).toBeUndefined();
  const resolved = await Promise.resolve(reader);
  expect(resolved).toBe(reader);
  expect(sent).toHaveLength(0);
  await resolved.subjects.previews.get({ query: { ids: ID } });
  expect(sent.map(({ url }) => url)).toEqual([`${ORIGIN}/v1/subjects/previews?ids=${ID}`]);
});

test('a subject read answers like an Eden Treaty call, with the JSON as the kernel sent it', async () => {
  const { sent, client } = recordingClient([json(200, { subject, account: null, summary: null, related: {} })]);
  const { data, error, status } = await client.subjects({ id: ID }).get();
  expect(sent.map(({ url, method }) => [url, method])).toEqual([[`${ORIGIN}/v1/subjects/${ID}`, 'GET']]);
  expect(status).toBe(200);
  expect(error).toBeNull();
  expect(data).toEqual({ subject, account: null, summary: null, related: {} });
  expect(typeof data?.subject.descriptions.en).toBe('string');
});

test('the mounted page response retains native stream and viewer variants', async () => {
  const responses: SubjectPageResponse[] = [
    {
      subject: ID,
      profile: 'released',
      template: { scope: 'generic', key: null },
      document: { type: 'text', text: 'Reading' },
      reads: {},
      streams: {
        selected: 'editions',
        entries: [{ node: 'editions', property: 'schema:hasPart', direction: 'forward' }],
      },
      viewer: { state: 'account', account: ID, context: ID, actions: { statementPropose: 'denied' } },
    },
    {
      subject: ID,
      profile: 'released',
      template: { scope: 'generic', key: null },
      document: { type: 'text', text: 'Reading' },
      reads: {},
      viewer: { kind: 'anonymous' },
      actions: [{ action: 'statement:propose', operationId: 'propose', state: 'denied' }],
    },
  ];
  const { sent, client } = recordingClient(responses.map((body) => json(200, body)));
  for (const expected of responses) {
    const result = await client.pages.$read.post({ target: { subject: ID }, languages: ['en'] });
    if (result.error) throw result.error;
    expectTypeOf(result.data).toEqualTypeOf<SubjectPageResponse>();
    expect(result.data).toEqual(expected);
    if ('reads' in result.data && result.data.viewer && 'state' in result.data.viewer) {
      expectTypeOf(result.data.viewer.actions.statementPropose).toEqualTypeOf<'allowed' | 'denied' | 'unavailable'>();
    }
  }
  expect(sent.map(({ url, method }) => [url, method])).toEqual([
    [`${ORIGIN}/v1/pages:read`, 'POST'],
    [`${ORIGIN}/v1/pages:read`, 'POST'],
  ]);
});

test('a problem is the error value and no data', async () => {
  const problem = {
    type: 'https://rezics.com/problems/not_found',
    title: 'Not Found',
    status: 404,
    code: 'not_found',
    retryable: false,
    effect_status: 'not_applicable',
    request_id: '019a1b2c-3d4e-7f00-8a00-0000000000ff',
  };
  const { client } = recordingClient([json(404, problem)]);
  const { data, error, status } = await client.subjects({ id: ID }).get();
  expect(status).toBe(404);
  expect(data).toBeNull();
  expect(error).toMatchObject({ status: 404, value: problem });
});

test('the client sends back the session token the kernel last gave it', async () => {
  const tokens: string[] = [];
  const { sent, client } = recordingClient(
    [
      json(200, { subject, summary: null, related: {} }, { [SESSION_HEADER]: 'first' }),
      json(200, { subject, summary: null, related: {} }),
      json(200, { subject, summary: null, related: {} }, { [SESSION_HEADER]: 'second' }),
      json(200, { subject, summary: null, related: {} }),
    ],
    { headers: { authorization: 'Bearer reader' }, session: 'earlier', onSession: (token) => tokens.push(token) },
  );
  for (let n = 0; n < 4; n++) await client.subjects({ id: ID }).get();
  expect(SESSION_HEADER).toBe('rezics-session-token');
  expect(sent.map(({ headers }) => headers.get(SESSION_HEADER))).toEqual(['earlier', 'first', 'first', 'second']);
  expect(sent.every(({ headers }) => headers.get('authorization') === 'Bearer reader')).toBe(true);
  expect(tokens).toEqual(['first', 'second']);
});

test("a create sends its idempotency key and JSON body, as the kernel's route types require", async () => {
  const { sent, client } = recordingClient([json(201, { subject }, { location: `/v1/subjects/${ID}` })]);
  const body = { type: 'schema:Book', labels: { en: '1984' } };
  const { data, status } = await client.subjects.post(body, { headers: { 'idempotency-key': '"k-1"' } });
  expect(status).toBe(201);
  expect(data?.subject.id).toBe(ID);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.url).toBe(`${ORIGIN}/v1/subjects`);
  expect(sent[0]!.method).toBe('POST');
  expect(await sent[0]!.text()).toBe(JSON.stringify(body));
  expect(sent[0]!.headers.get('idempotency-key')).toBe('"k-1"');
  expect(sent[0]!.headers.get('content-type')).toBe('application/json');
});

test('activation transport preserves progress and retries an unknown intent with its original operands and key', async () => {
  const progress: HostedPublicationActivationProgress = {
    catalogueId: ID,
    stageId: '019a1b2c-3d4e-7f00-8a00-000000000002',
    state: 'checking',
    passId: '019a1b2c-3d4e-7f00-8a00-000000000003',
    checkedTargetCount: '9007199254740993',
    totalTargetCount: '9007199254740994',
    candidateGenerationId: '019a1b2c-3d4e-7f00-8a00-000000000004',
    publicationId: null,
    restartRequired: false,
  };
  const cases = [
    ['$startActivation', progress],
    ['$advanceActivation', { ...progress, state: 'ready', checkedTargetCount: progress.totalTargetCount }],
    ['$advanceActivation', { ...progress, state: 'restart', restartRequired: true }],
    [
      '$activate',
      { ...progress, state: 'activated', publicationId: ID, checkedTargetCount: progress.totalTargetCount },
    ],
  ] as const;
  const problem = {
    type: 'https://rezics.com/problems/dependency_unavailable',
    title: 'Dependency Unavailable',
    status: 503,
    code: 'dependency_unavailable',
    retryable: true,
    effect_status: 'unknown',
    request_id: ID,
  };
  const privateHeaders = { 'cache-control': 'private, no-store' };
  const tokens: string[] = [];
  const { sent, client } = recordingClient(
    cases.flatMap(([, body], index) => [
      json(503, problem, { ...privateHeaders, [SESSION_HEADER]: `retry-${index}` }),
      json(200, body, privateHeaders),
    ]),
    { headers: { authorization: 'Bearer author' }, session: 'initial', onSession: (token) => tokens.push(token) },
  );
  const stage = client.hostedCatalogues({ id: ID }).publicationPreparations({ stageId: progress.stageId });
  for (const [index, [method, expected]] of cases.entries()) {
    const body = {};
    const key = `"activation-${index}"`;
    const options = { headers: { 'idempotency-key': key } };
    const unknown = await stage[method].post(body, options);
    expect(unknown.status).toBe(503);
    expect(unknown.data).toBeNull();
    expect(unknown.error).toMatchObject({ status: 503, value: problem });
    expect(unknown.response.headers.get('cache-control')).toBe('private, no-store');
    expect(sent).toHaveLength(index * 2 + 1);
    const retry = await stage[method].post(body, options);
    expect(retry.status).toBe(200);
    expect(retry.error).toBeNull();
    expect(retry.data).toEqual(expected);
    expect(retry.response.headers.get('cache-control')).toBe('private, no-store');
    const requests = sent.slice(-2);
    for (const request of requests) {
      expect(request.url).toBe(
        `${ORIGIN}/v1/hostedCatalogues/${ID}/publicationPreparations/${progress.stageId}:${method.slice(1)}`,
      );
      expect(request.method).toBe('POST');
      expect(await request.text()).toBe('{}');
      expect(request.headers.get('authorization')).toBe('Bearer author');
      expect(request.headers.get('idempotency-key')).toBe(key);
    }
    expect(requests.map(({ headers }) => headers.get(SESSION_HEADER))).toEqual([
      index === 0 ? 'initial' : `retry-${index - 1}`,
      `retry-${index}`,
    ]);
  }
  expect(tokens).toEqual(cases.map((_, index) => `retry-${index}`));
});

test('the derived subjects group keeps native counts and routes contributed by other modules', async () => {
  const { sent, client } = recordingClient([
    json(200, { content: null }, { [SESSION_HEADER]: 'count-read' }),
    json(200, { counts: [{ kind: 'like', count: 2 }] }),
    json(200, { subject, account: null, summary: null, related: {} }),
  ]);
  const subjects: KernelSubjectsClient = client.subjects;
  const counts = await subjects({ id: ID }).counts.get();
  expect(counts.data).toEqual({ content: null });
  const reactions = await subjects({ id: ID }).reactions.get();
  expect(reactions.data?.counts).toEqual([{ kind: 'like', count: 2 }]);
  const read = await subjects({ id: ID }).get();
  if (read.error) throw read.error;
  const data: SubjectRead = read.data;
  expect(data.subject.id).toBe(ID);
  expect(sent.map(({ headers }) => headers.get(SESSION_HEADER))).toEqual([null, 'count-read', 'count-read']);
});

test('the generated account client reads the Inbox and unread summary', async () => {
  const { sent, client } = recordingClient([json(200, { items: [], next: null }), json(200, { unread: 0 })]);
  const inbox = await client.accounts({ accountId: ID }).notifications.get();
  const unread = await client.accounts({ accountId: ID }).notifications.count.get();
  const page: NoticeInboxPage = inbox.data!;
  const first: NoticeInboxItem | undefined = page.items[0];
  const summary: UnreadNoticeSummary = unread.data!;
  expectTypeOf(first).toEqualTypeOf<NoticeInboxItem | undefined>();
  expectTypeOf(summary).toEqualTypeOf<UnreadNoticeSummary>();
  expect(sent.map(({ url, method }) => [url, method])).toEqual([
    [`${ORIGIN}/v1/accounts/${ID}/notifications`, 'GET'],
    [`${ORIGIN}/v1/accounts/${ID}/notifications/count`, 'GET'],
  ]);
});

test('profile and managed-account readers expose the mounted account responses', async () => {
  const organizationAccount = { id: `${ID}-org`, kind: 'organization', handle: 'club', displayName: 'Club' } as const;
  const { sent, client } = recordingClient([
    json(200, { profile: { avatar: null } }),
    json(200, {
      account: { id: ID, kind: 'actor', handle: 'reader', displayName: 'Reader' },
      organizations: {
        state: 'ready',
        items: [{ account: organizationAccount, role: 'owner' }],
        next: null,
      },
      responsibilities: {
        items: [{ reservationId: `${ID}-reservation`, accountId: ID, account: organizationAccount, state: 'current' }],
        next: null,
      },
    }),
  ]);
  const profile = await client.accounts({ accountId: ID }).profile.get();
  const managed = await client.me.managedAccounts.get({ query: { organizationsCursor: 'selected-page' } });
  const accountProfile: AccountProfile = profile.data!.profile;
  const avatar: AccountAvatar | null = accountProfile.avatar;
  const accountProfileResponse: AccountProfileResponse = profile.data!;
  const page: ManagedAccountsPage = managed.data!;
  const organization: ManagedAccountOrganization | undefined = page.organizations.items[0];
  const responsibility: ManagedAccountResponsibility | undefined = page.responsibilities.items[0];

  expectTypeOf(accountProfileResponse.profile).toEqualTypeOf<AccountProfile>();
  expectTypeOf(avatar).toEqualTypeOf<AccountAvatar | null>();
  expectTypeOf(page.account.id).toEqualTypeOf<string>();
  expectTypeOf(organization).toEqualTypeOf<ManagedAccountOrganization | undefined>();
  expectTypeOf(responsibility).toEqualTypeOf<ManagedAccountResponsibility | undefined>();
  expect(page.account.id).toBe(ID);
  expect(organization?.account.kind).toBe('organization');
  expect(responsibility?.state).toBe('current');
  expect(sent.map(({ url, method }) => [url, method])).toEqual([
    [`${ORIGIN}/v1/accounts/${ID}/profile`, 'GET'],
    [`${ORIGIN}/v1/me/managedAccounts?organizationsCursor=selected-page`, 'GET'],
  ]);
});

test('reviewed Person requests use native evidence query and preserve ordered decimal identity', async () => {
  const endpoint = {
    subject: ID,
    revision: 7,
    securityRevision: '9007199254740993',
    source: 'bangumi' as const,
    externalId: 'person:123',
    claimTransactionId: ID,
    property: 'wdt:P6298' as const,
    value: '123',
  };
  const other = { ...endpoint, subject: '019a1b2c-3d4e-7f00-8a00-000000000002' };
  const body: ReviewedPersonMerge = {
    subjects: [ID, other.subject],
    expectedIdentity: { endpoints: [endpoint, other] },
  };
  const { sent, client } = recordingClient(
    [
      json(200, { subject, reviewedIdentity: endpoint }),
      json(202, { operation: { id: ID } }, { Location: `/v1/subjectIdentityOperations/${ID}` }),
      json(200, { operation: { id: ID, done: false } }),
    ],
    { session: 'viewer' },
  );
  const reviewed = reviewedPersonRequests(client);
  const read = await reviewed.read(ID, endpoint);
  expect(read.data).toMatchObject({ reviewedIdentity: { securityRevision: endpoint.securityRevision } });
  expect(new URL(sent[0]!.url).searchParams.get('reviewIdentitySource')).toBe('bangumi');
  expect(new URL(sent[0]!.url).searchParams.get('reviewIdentityExternalId')).toBe('person:123');
  expect(new URL(sent[0]!.url).searchParams.get('includeViewerActions')).toBe('true');
  const admitted = await reviewed.merge(body, { headers: { 'idempotency-key': '"review"' } });
  expect(admitted.status).toBe(202);
  expect(admitted.data?.operation.id).toBe(ID);
  expect(identityOperationLocation(admitted.response.headers, ID)).toBe(`/v1/subjectIdentityOperations/${ID}`);
  const pending = await reviewed.operationAt(`/v1/subjectIdentityOperations/${ID}`);
  expect(pending.data?.operation).toEqual({ id: ID, done: false });
  expect(sent[2]!.url).toBe(`${ORIGIN}/v1/subjectIdentityOperations/${ID}`);
  expect(identityOperationId(`/v1/subjectIdentityOperations/${ID}`)).toBe(ID);
  expect(() => identityOperationLocation(new Headers(), ID)).toThrow('Invalid native identity admission');
  expect(sent[0]!.redirect).toBe('manual');
  expect(sent[1]!.url).toBe(`${ORIGIN}/v1/subjects:merge`);
  expect(sent[1]!.method).toBe('POST');
  expect(sent[1]!.headers.get(SESSION_HEADER)).toBe('viewer');
  expect(sent[1]!.headers.get('idempotency-key')).toBe('"review"');
  expect(await sent[1]!.json()).toEqual(body);
  expect(isReviewedPersonEndpoint(endpoint)).toBe(true);
  expect(isReviewedPersonEndpoint({ ...endpoint, securityRevision: '0' })).toBe(true);
  for (const securityRevision of ['00', '01', '-1', '0\n'])
    expect(isReviewedPersonEndpoint({ ...endpoint, securityRevision })).toBe(false);
  expect(isReviewedPersonEndpoint({ ...endpoint, privateClaim: ID })).toBe(false);
});

test('reviewed Person evidence accepts exactly the four source keys with their interpreted identifiers', async () => {
  const OTHER = '019a1b2c-3d4e-7f00-8a00-000000000002';
  const claims = [
    { source: 'bangumi', externalId: 'person:123', property: 'wdt:P6298', value: '123' },
    { source: 'bangumi_cross_media', externalId: 'person:123', property: 'wdt:P6298', value: '123' },
    { source: 'vndb', externalId: 's123', property: 'wdt:P3180', value: 's123' },
    { source: 'vndb_cross_media', externalId: 's123', property: 'wdt:P3180', value: 's123' },
  ] as const;
  const endpoints = claims.map((claim) => ({
    subject: ID,
    revision: 7,
    securityRevision: '9007199254740993',
    claimTransactionId: ID,
    ...claim,
  }));
  for (const endpoint of endpoints) {
    expect(isReviewedPersonEndpoint(endpoint)).toBe(true);
    expect(isReviewedPersonEndpoint({ ...endpoint, value: '124' })).toBe(false);
  }
  expect(isReviewedPersonSource({ source: 'bangumi_cross_media', externalId: 's123' })).toBe(false);
  expect(isReviewedPersonSource({ source: 'vndb_cross_media', externalId: 'person:123' })).toBe(false);
  expect(isReviewedPersonSource({ source: 'anilist', externalId: 'person:123' })).toBe(false);
  const input = reviewedPersonMergeInput({
    subjects: [ID, OTHER],
    expectedIdentity: { endpoints: [endpoints[1], { ...endpoints[3], subject: OTHER }] },
  });
  expect(input.expectedIdentity.endpoints.map((endpoint) => endpoint.source)).toEqual([
    'bangumi_cross_media',
    'vndb_cross_media',
  ]);
  expect(() =>
    reviewedPersonMergeInput({
      subjects: [ID, OTHER],
      expectedIdentity: { endpoints: [{ ...endpoints[3], subject: OTHER }, endpoints[1]] },
    }),
  ).toThrow(TypeError);
  const { sent, client } = recordingClient([json(200, { subject, reviewedIdentity: null })]);
  await reviewedPersonRequests(client).read(ID, claims[3]);
  expect(new URL(sent[0]!.url).searchParams.get('reviewIdentitySource')).toBe('vndb_cross_media');
  expect(new URL(sent[0]!.url).searchParams.get('reviewIdentityExternalId')).toBe('s123');
});

test('installed identity operation poll types distinguish pending from published results', async () => {
  type Admission = NonNullable<Awaited<ReturnType<KernelClient['subjects']['$merge']['post']>>['data']>;
  expectTypeOf<SubjectIdentityOperationAdmission>().toEqualTypeOf<Admission>();
  const OTHER = '019a1b2c-3d4e-7f00-8a00-000000000002';
  const { sent, client } = recordingClient([
    json(200, { operation: { id: ID, done: false } }),
    json(200, {
      operation: {
        id: ID,
        done: true,
        result: { survivor: ID, redirected: OTHER, revision: 2 },
      },
    }),
  ]);
  const reviewed = reviewedPersonRequests(client);
  const pending = await reviewed.operation(ID);
  expect(pending.status).toBe(200);
  expect(pending.data?.operation).toEqual({ id: ID, done: false });
  const published = await reviewed.operation(ID);
  expectTypeOf(published.data!).toEqualTypeOf<SubjectIdentityOperationRead>();
  expectTypeOf(published.data!.operation).toEqualTypeOf<SubjectIdentityOperation>();
  expect(published.data?.operation).toEqual({
    id: ID,
    done: true,
    result: { survivor: ID, redirected: OTHER, revision: 2 },
  });
  expect(sent.map((row) => row.url)).toEqual([
    `${ORIGIN}/v1/subjectIdentityOperations/${ID}`,
    `${ORIGIN}/v1/subjectIdentityOperations/${ID}`,
  ]);
  expectTypeOf(published.data!.operation).toMatchTypeOf<
    | { id: string; done: false }
    | { id: string; done: true; result: { survivor: string; redirected: string; revision: number } }
  >();
});

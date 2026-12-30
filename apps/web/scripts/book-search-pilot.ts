/** One opt-in catalogue for a fresh, isolated local development stack. */
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { createKernelClient, decodeKernelFailure, type KernelClient } from '@rezics/client';
import { bundledDigest } from '@rezics/definitions/bundled';
import { createAccountTokenProvider } from '../../../services/importer/src/api/credentials.ts';
import { bookConditions, bookKeywords } from '../src/search/book-criteria-model.ts';
import { discoverySearchHref, type SearchLoaderDeps } from '../src/search/search-params.ts';
import { bookCharacters, bookChapters } from '../src/subject/book-count-properties.ts';

const stack = resolve(import.meta.dir, '../../../.temp/local-stack');
const manifest = resolve(stack, 'book-search.json');
const query = 'Glass Almanac';
const title = 'The Glass Almanac';
const book = 'schema:Book';
const edition = 'bf:Instance';
const initial = { [bookCharacters]: 900000, [bookChapters]: 90 };
const corrected = { [bookCharacters]: 1400000, [bookChapters]: 120 };
const minimum = { [bookCharacters]: 1000000, [bookChapters]: 100 };
const fields = [bookCharacters, bookChapters] as const;

class PilotError extends Error {}

async function clients() {
  const env = process.env;
  const name = env.REZICS_SEARCH_PILOT;
  const loopback = /^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/;
  const web = env.REZICS_LOCAL_STACK_WEB_ORIGIN;
  if (
    env.NODE_ENV !== 'development' ||
    env.REZICS_BOOKS_PILOT ||
    !name ||
    !/^rezics-search-pilot-[a-f0-9]{32}$/.test(name) ||
    !web ||
    !loopback.test(web) ||
    env.KERNEL_DATABASE_CONTAINER !== name + '-pg' ||
    env.KERNEL_DATABASE_VOLUME !== name + '-pg' ||
    env.KERNEL_PRESENCE_REDIS_CONTAINER !== name + '-presence' ||
    env.KERNEL_SEARCH_CONTAINER !== name + '-os' ||
    env.KERNEL_SEARCH_VOLUME !== name + '-os'
  )
    throw new PilotError('Use a dedicated development export as described in scripts/book-search-pilot.md');

  const seed = parseEnv(await Bun.file(resolve(stack, 'seed.env')).text());
  const local = parseEnv(await Bun.file(resolve(stack, '../../services/kernel/.env')).text());
  const database = URL.parse(local.DATABASE_URL ?? '');
  const kernel = seed.KERNEL_ORIGIN;
  const authOrigin = seed.AUTH_ORIGIN;
  const account = seed.REZICS_DEV_PERSONA_ACCOUNT;
  const client = seed.REZICS_DEV_PERSONA_CLIENT;
  const accountKeyPath = resolve(stack, 'importer.jwk');
  if (
    database?.hostname !== '127.0.0.1' ||
    database.port !== env.KERNEL_DATABASE_PORT ||
    local.OPENSEARCH_URL !== 'http://127.0.0.1:' + env.KERNEL_SEARCH_PORT ||
    local.KERNEL_PRESENCE_REDIS_URL !== 'redis://127.0.0.1:' + env.KERNEL_PRESENCE_REDIS_PORT ||
    !kernel ||
    !loopback.test(kernel) ||
    kernel !== env.REZICS_LOCAL_STACK_KERNEL_ORIGIN ||
    kernel !== 'http://' + local.KERNEL_HOSTNAME + ':' + local.KERNEL_PORT ||
    !authOrigin ||
    !loopback.test(authOrigin) ||
    authOrigin !== env.REZICS_LOCAL_STACK_ISSUER_ORIGIN ||
    authOrigin !== local.AUTH_ISSUER ||
    !account ||
    !client ||
    seed.REZICS_DEV_PERSONA_ACCOUNT_KEY !== accountKeyPath
  )
    throw new PilotError('The development persona and all stores must belong to this loopback stack');

  const guest = createKernelClient(kernel);
  const active = received('active definitions', await guest.definitions.active.get());
  if (active.digest !== bundledDigest)
    throw new PilotError('The local stack needs this checkout’s bundled definitions');
  const token = await createAccountTokenProvider({
    accountKeyPath,
    account,
    client,
    authOrigin,
    scopes: ['subject:create', 'subject:read', 'statement:propose'],
  });
  const editor = createKernelClient(kernel, { headers: { authorization: 'Bearer ' + (await token()) } });
  return { web, guest, editor };
}

function received<T>(step: string, result: { status: number; data?: T | null; error?: unknown }): T {
  if (result.error || !result.data || (result.status !== 200 && result.status !== 201)) {
    const failure = decodeKernelFailure(result);
    const reason = failure.kind === 'problem' ? failure.problem.code : failure.kind;
    throw new PilotError(`${step} failed with HTTP ${result.status} (${reason})`);
  }
  return result.data;
}

const command = (name: string) => ({
  headers: { 'idempotency-key': JSON.stringify('book-search-pilot-v1-' + name) },
  fetch: { redirect: 'manual' as const },
});
const snak = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
function fact(property: string, value: string | number) {
  if (typeof value === 'number') return { ...snak(property, { amount: '+' + value, unit: '1' }), references: [] };
  return {
    ...snak(property, value),
    references: [{ parts: [snak('schema:url', 'https://example.org/glass-almanac')] }],
  };
}

async function catalogue(editor: KernelClient) {
  async function create(
    name: string,
    type: string,
    label: string,
    facts: Record<string, string | string[] | number> = {},
  ) {
    const statements = Object.fromEntries(
      Object.entries(facts).map(([property, values]) => [
        property,
        (Array.isArray(values) ? values : [values]).map((value) => fact(property, value)),
      ]),
    );
    const { subject } = received(
      name,
      await editor.subjects.post({ type, labels: { en: label }, statements }, command(name)),
    );
    if (!subject.id || subject.type !== type) throw new PilotError('Unexpected Subject for ' + name);
    return subject;
  }

  const scheme = (await create('scheme', 'skos:ConceptScheme', 'Almanac themes')).id;
  const tag = async (key: string, label: string) =>
    (await create(key, 'skos:Concept', label, { 'skos:inScheme': scheme })).id;
  const required = await tag('sky', 'Stargazing');
  const excluded = await tag('war', 'Warfare');
  const mira = await create('mira', 'schema:Person', 'Mira Vale');
  const eric = await create('eric', 'schema:Person', 'Eric Lin');
  const work = await create('work', book, title, { 'schema:author': mira.id, [bookKeywords]: required, ...initial });
  const namesake = await create('namesake', book, title, {
    'schema:author': eric.id,
    [bookKeywords]: required,
    [bookCharacters]: 1100000,
  });
  const pocket = await create('edition', edition, title + ' · Pocket edition', {
    'schema:exampleOfWork': namesake.id,
    'schema:author': eric.id,
    'schema:inLanguage': 'fr',
    [bookCharacters]: 1250000,
    [bookChapters]: 105,
  });
  const both = await create('both', book, 'Glass Almanac of the Siege', {
    [bookKeywords]: [required, excluded],
    [bookCharacters]: 1300000,
    [bookChapters]: 110,
  });
  const neither = await create('neither', book, 'Glass Almanac of Orchards', {
    [bookCharacters]: 1500000,
    [bookChapters]: 130,
  });
  return {
    work,
    scheme,
    required,
    excluded,
    namesake: namesake.id,
    edition: pocket.id,
    both: both.id,
    neither: neither.id,
  };
}

type Sample = Awaited<ReturnType<typeof catalogue>>;

async function correct({ work }: Sample, editor: KernelClient, guest: KernelClient) {
  const receipts = [];
  for (const property of fields) {
    // The original creation receipt fixes the baseline even when resuming after a lost PATCH response.
    const original = work.statements[property];
    const expectedCandidate = original?.[0]?.id;
    if (!expectedCandidate || original?.length !== 1) throw new PilotError('Missing creation value for ' + property);
    const receipt = received(
      property,
      await editor
        .subjects({ id: work.id })
        .counts.patch(
          { property, expectedCandidate, statement: fact(property, corrected[property]) },
          command('edit-' + property),
        ),
    );
    if (
      receipt.subject !== work.id ||
      receipt.property !== property ||
      !Number.isSafeInteger(receipt.revision) ||
      receipt.revision < 1 ||
      !receipt.candidate ||
      receipt.candidate === expectedCandidate
    )
      throw new PilotError('Unexpected edit receipt for ' + property);
    receipts.push({
      property,
      before: initial[property],
      after: corrected[property],
      expectedCandidate,
      candidate: receipt.candidate,
      revision: receipt.revision,
    });
  }
  const { subject } = received(
    'anonymous readback',
    await guest.subjects({ id: work.id }).get({ query: { language: 'en' } }),
  );
  for (const receipt of receipts) {
    const selected = subject.statements[receipt.property];
    const value = selected?.[0]?.value;
    const content = value?.type === 'value' ? value.content : undefined;
    if (
      subject.id !== work.id ||
      subject.type !== book ||
      subject.revision < receipt.revision ||
      selected?.length !== 1 ||
      selected[0]?.id !== receipt.candidate ||
      selected[0].property.id !== receipt.property ||
      !content ||
      typeof content !== 'object' ||
      !('unit' in content) ||
      content.unit !== '1' ||
      !('amount' in content) ||
      content.amount !== '+' + receipt.after
    )
      throw new PilotError('The current public value does not confirm ' + receipt.property);
  }
  return receipts;
}

function visits(web: string, sample: Sample) {
  const { scheme, required, excluded, work, namesake, edition: pocket, both, neither } = sample;
  const include = bookConditions(undefined).add({ id: required, scheme, includeChildren: false, excluded: false });
  const condition = bookConditions(include).add({ id: excluded, scheme, includeChildren: false, excluded: true });
  const plain: SearchLoaderDeps = { query, type: book, facets: {}, sort: undefined, cursor: undefined };
  const ranges = Object.fromEntries(
    fields.map((key) => [key, { type: 'quantity' as const, unit: '1', gte: String(minimum[key]) }]),
  );
  const visit = (request: SearchLoaderDeps, expected: string[]) => ({
    url: web + discoverySearchHref('en', request),
    expected,
  });
  return {
    titles: visit(plain, [work.id, namesake, both, neither]),
    filtered: visit({ ...plain, ranges, condition }, [work.id]),
    withoutExclusion: visit({ ...plain, ranges, condition: include }, [work.id, both]),
    edition: visit({ ...plain, type: edition, ranges }, [pocket]),
  };
}

async function prepare() {
  const { editor, guest, web } = await clients();
  const sample = await catalogue(editor);
  const { work, ...ids } = sample;
  const edits = await correct(sample, editor, guest);
  const data = {
    preparedAt: new Date().toISOString(),
    release: bundledDigest,
    ids: { work: work.id, ...ids },
    edits,
    visits: visits(web, sample),
  };
  await Bun.write(manifest, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  console.info('Confirmed both public counts. Guest URLs and expected IDs are in .temp/local-stack/book-search.json.');
  console.info('Open ' + data.visits.filtered.url);
}

if (Bun.argv.length !== 3 || Bun.argv[2] !== 'prepare') {
  console.info(
    'bun run books:search-pilot prepare\nSee scripts/book-search-pilot.md for dedicated local setup and guest visits.',
  );
  if (Bun.argv[2] !== '--help') process.exitCode = 2;
} else {
  try {
    await prepare();
  } catch (error) {
    console.error(
      error instanceof PilotError
        ? error.message
        : 'Could not prepare the local Book search pilot. Check stack readiness.',
    );
    process.exitCode = 1;
  }
}

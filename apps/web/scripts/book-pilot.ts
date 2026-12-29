/** A small native catalogue for the dedicated loopback development stack. */
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { createKernelClient, decodeKernelFailure, type KernelClient } from '@rezics/client';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { sameBookBody } from '@rezics/reader/source';
import * as v from 'valibot';
import { booksPilotAuthorScopes } from '../../../services/auth/scripts/books-pilot.ts';
import { createAccountTokenProvider } from '../../../services/importer/src/api/credentials.ts';
import { normalizeBookIsbn } from '../src/books/catalogue/isbn-intake.ts';
import { hostedOccurrenceId } from '../src/studio/hosted-structure.ts';
import { createJourneyPost, publishJourneyChapters } from '../tests/native/hosted-book-journey-fixture.ts';
import { bookCoverageInput } from './book-coverage.ts';
import { observePilot } from './book-pilot-reader.ts';

const stack = resolve(import.meta.dir, '../../../.temp/local-stack');
const output = resolve(stack, 'books');
const title = 'The Lantern Ferry';
const isbn = '0-306-40615-2';
const proof = 'The Sounding Bell';
const verify = 'verify-withdraw-revoke';

async function clients() {
  const seed = parseEnv(await Bun.file(resolve(stack, 'seed.env')).text());
  const local = parseEnv(await Bun.file(resolve(stack, '../../services/kernel/.env')).text());
  const authorScopes = booksPilotAuthorScopes(local);
  const origin = seed.KERNEL_ORIGIN;
  const authOrigin = seed.AUTH_ORIGIN;
  const account = seed.REZICS_DEV_PERSONA_ACCOUNT;
  const key = resolve(stack, 'importer.jwk');
  if (
    !authorScopes ||
    !origin ||
    origin !== process.env.REZICS_LOCAL_STACK_KERNEL_ORIGIN ||
    !authOrigin ||
    authOrigin !== process.env.REZICS_LOCAL_STACK_ISSUER_ORIGIN ||
    !account ||
    !seed.REZICS_DEV_PERSONA_CLIENT ||
    !seed.REZICS_DEV_SHOWCASE_CLIENT ||
    seed.REZICS_DEV_SHOWCASE_ACCOUNT_KEY !== key ||
    seed.REZICS_DEV_PERSONA_ACCOUNT_KEY !== key
  )
    throw new Error('Use the dedicated Books development stack and its own local persona');

  async function connect(client: string, scopes: string[]) {
    const token = await createAccountTokenProvider({
      accountKeyPath: key,
      account: account!,
      client,
      authOrigin: authOrigin!,
      scopes,
    });
    return createKernelClient(origin!, { headers: { authorization: 'Bearer ' + (await token()) } });
  }
  return {
    account,
    editor: await connect(seed.REZICS_DEV_PERSONA_CLIENT, ['subject:create', 'subject:read', 'statement:propose']),
    author: await connect(seed.REZICS_DEV_SHOWCASE_CLIENT, authorScopes),
  };
}

const key = (name: string) => 'books-pilot-v1-' + name;
const command = (name: string) => ({ headers: { 'idempotency-key': JSON.stringify(key(name)) } });
function received<T>(operation: string, result: { status: number; data?: T | null; error?: unknown }): T {
  if (result.error || !result.data || (result.status !== 201 && result.status !== 200)) {
    const failure = decodeKernelFailure(result);
    const reason = failure.kind === 'problem' ? failure.problem.code : failure.kind;
    throw new Error(operation + ' failed with HTTP ' + result.status + ' (' + reason + ')');
  }
  return result.data;
}

const snak = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
function fact(id: string, content: unknown) {
  return {
    ...snak(id, content),
    rank: 'normal',
    references: [{ parts: [snak('schema:url', 'https://example.org/books-pilot')] }],
    qualifiers: id === 'rezics:chapter' ? [snak('schema:position', '1')] : [],
  };
}

async function subject(
  editor: KernelClient,
  name: string,
  type: string,
  label: string,
  facts: Record<string, unknown> = {},
  description?: string,
) {
  const result = await editor.subjects.post(
    {
      type,
      labels: { en: label },
      statements: Object.fromEntries(
        Object.entries(facts).map(([id, content]) => [
          id,
          (Array.isArray(content) ? content : [content]).map((value) => fact(id, value)),
        ]),
      ),
      ...(description && { descriptions: { en: description } }),
    },
    command(name),
  );
  const { subject } = received(name, result);
  if (!subject.id || subject.type !== type) throw new Error('Unexpected Subject for ' + name);
  return subject.id;
}

const serial = [
  [
    'The Last Fare',
    'Nell counted seven tickets for six passengers. Under the brass lamp, the last ticket showed a pier the river had swallowed before she was born.',
  ],
  [
    'A Light Below',
    'At low tide a green light flickered beneath the ferry. Nell lowered the empty passenger seat on a rope. It came back carrying a dry pair of boots.',
  ],
] as const;
const pocket = [
  [
    'Le billet de trop',
    'Nell compta sept billets pour six passagers. Sous la lampe de cuivre, le dernier portait le nom d’un quai englouti bien avant sa naissance.',
  ],
  [
    'La marée basse',
    'Une lumière verte brillait sous le bac. Nell descendit le siège vide au bout d’une corde. Il remonta avec une paire de bottes sèches. Dans la botte gauche, Nell trouva son propre billet pour le lendemain.',
  ],
] as const;
const bell = [
  [
    'The Missing Minute',
    'Every noon the bell rang thirteen times. The last note belonged to a minute that nobody in the village could remember.',
  ],
] as const;

function pilotPost(name: string, suffix: string, prose: string) {
  const id = key(name + '-' + suffix);
  return { id, body: fromPlainText(prose, 'text', () => id) };
}

// The author publishes only the opening. Each private Post gets its own Book-scoped permission.
async function publish(
  author: KernelClient,
  subjectId: string,
  name: string,
  label: string,
  language: string,
  text: readonly (readonly [string, string])[],
) {
  function post(suffix: string, heading: string, prose: string, opening = false) {
    const { id, body } = pilotPost(name, suffix, prose);
    return createJourneyPost(
      author,
      PAGE_GLOBAL_CONTEXT,
      opening ? subjectId : null,
      heading,
      body,
      opening ? 'published' : 'draft',
      'CC-BY-4.0',
      id,
    );
  }
  const opening = await post('opening', label, text.map(([chapter]) => chapter).join(' · '), true);
  const catalogueId = opening.postId;
  const chapters = [];
  for (const [position, [title, prose]] of text.entries()) {
    const source = await post('source-' + position, title, prose);
    const occurrenceId = await hostedOccurrenceId(catalogueId, key(name + '-chapter-' + position));
    chapters.push({ title, occurrenceId, post: source });
  }
  const release = await publishJourneyChapters(author, opening, chapters, key(name + '-outline'), language);
  return {
    ...release,
    chapters: chapters.map(({ occurrenceId }) => ({ catalogueId, occurrenceId, language })),
  };
}

const row = (id: string, type: 'schema:Book' | 'bf:Instance', query = title) => ({ id, type, language: 'en', query });
async function prepare(editor: KernelClient, author: KernelClient) {
  const ada = await subject(editor, 'author', 'schema:Person', 'Ada Marsh');
  const louise = await subject(editor, 'translator', 'schema:Person', 'Louise Vidal');
  const tag = await subject(editor, 'tag', 'skos:Concept', 'Ferries');
  const web = await subject(editor, 'web', 'skos:Concept', 'Web serial');
  const paperback = await subject(editor, 'paperback', 'skos:Concept', 'Pocket paperback');
  const words = serial
    .map(([, prose]) => prose)
    .join(' ')
    .split(/\s+/).length;
  const work = await subject(editor, 'work', 'schema:Book', title, {
    'schema:author': ada,
    'schema:keywords': tag,
    'schema:wordCount': { amount: '+' + words, unit: '1' },
    'schema:inLanguage': 'en',
    'schema:abstract': {
      document: fromPlainText('One fare has no passenger. Nell follows the missing traveller downriver.', 'text', () =>
        key('abstract'),
      ),
      language: 'en',
      licence: 'CC-BY-4.0',
    },
  });
  const shared = {
    'schema:author': ada,
    'schema:exampleOfWork': work,
    'schema:isbn': normalizeBookIsbn(isbn),
  };
  const english = await subject(
    editor,
    'english',
    'bf:Instance',
    title,
    {
      ...shared,
      'schema:inLanguage': 'en',
      'wdt:P437': web,
    },
    'English Web serial by Ada Marsh.',
  );
  const french = await subject(
    editor,
    'french',
    'bf:Instance',
    title,
    {
      ...shared,
      'schema:inLanguage': 'fr',
      'wdt:P437': paperback,
      'schema:translator': louise,
    },
    'French pocket paperback translated by Louise Vidal.',
  );
  const en = await publish(author, english, 'serial', title + ' · Web serial', 'en', serial);
  const fr = await publish(author, french, 'pocket', title + ' · French pocket edition', 'fr', pocket);
  const editions = [
    { ...row(english, 'bf:Instance'), chapters: en.chapters },
    { ...row(french, 'bf:Instance'), chapters: fr.chapters },
  ];
  const stable = [row(work, 'schema:Book'), ...editions];
  await write('title', stable);
  await write(
    'isbn',
    editions.map((item) => ({ ...item, query: isbn })),
  );

  const other = await subject(editor, 'other-author', 'schema:Person', 'Otis Reed');
  const craft = await subject(editor, 'boatbuilding', 'skos:Concept', 'Boatbuilding');
  const namesake = await subject(editor, 'namesake', 'schema:Book', title, {
    'schema:author': other,
    'schema:keywords': [tag, craft],
  });
  const indexed = await subject(editor, 'index', 'schema:Chapter', 'The Boatbuilder');
  const print = await subject(
    editor,
    'print',
    'bf:Instance',
    title,
    {
      'schema:exampleOfWork': namesake,
      'schema:author': other,
      'schema:inLanguage': 'de',
      'rezics:chapter': indexed,
    },
    'German print edition of the work by Otis Reed.',
  );
  const { separate, control } = await proofCopy(editor, author);
  await write('all', [
    ...stable,
    row(namesake, 'schema:Book'),
    row(print, 'bf:Instance'),
    { ...row(separate, 'schema:Book', proof), chapters: control.chapters },
  ]);
}

async function write(name: string, data: v.InferInput<typeof bookCoverageInput>) {
  v.parse(bookCoverageInput, data);
  await Bun.write(resolve(output, name + '.json'), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
}

// Recover the original receipts with the same keys. Never take a withdrawal target from a file or the CLI.
async function proofCopy(editor: KernelClient, author: KernelClient) {
  const separate = await subject(editor, 'bell', 'schema:Book', proof);
  const control = await publish(author, separate, 'bell', proof, 'en', bell);
  return { separate, control };
}

async function main(action: string) {
  if (
    action === verify &&
    (existsSync(resolve(import.meta.dir, '../../../.git')) ||
      process.env.REZICS_WALK_STACK_SLOT ||
      process.env.REZICS_SEARCH_PILOT)
  )
    throw new Error('Use a fresh dedicated Books export');
  const { editor, author, account } = await clients();
  if (action === 'prepare') {
    await mkdir(output, { recursive: true, mode: 0o700 });
    await prepare(editor, author);
    console.info('Prepared .temp/local-stack/books/{title,isbn,all}.json. Check anonymous discovery separately.');
    return;
  }
  const manifest = Bun.file(resolve(output, 'all.json'));
  if (!(await manifest.exists()) || manifest.size > 1024 * 1024) throw new Error('Prepare the pilot first');
  const prepared = await manifest.text();
  const samples = v.parse(bookCoverageInput, JSON.parse(prepared));
  const sample = samples.find((item) => item.query === proof);
  const chapter = sample?.chapters[0];
  if (!sample?.id || !chapter || chapter === 'unmapped') throw new Error('Prepare the withdrawal control first');
  if (
    action === verify &&
    (samples.length !== 6 ||
      samples.flatMap((row) => row.chapters).length !== 5 ||
      sample.type !== 'schema:Book' ||
      sample.chapters.length !== 1 ||
      chapter.language !== 'en' ||
      chapter.occurrenceId !== (await hostedOccurrenceId(chapter.catalogueId, key('bell-chapter-0'))))
  )
    throw new Error('The original chapter controls changed');
  const pilot =
    action === verify
      ? await observePilot(
          samples,
          sample.id,
          account,
          pilotPost('bell', 'source-0', bell[0][1]).body,
          pilotPost('pocket', 'source-1', pocket[1][1]).body,
        )
      : undefined;
  if (
    pilot &&
    pilot.positive.selection.occurrenceId !==
      (await hostedOccurrenceId(pilot.positive.publication.id, key('pocket-chapter-1')))
  )
    throw new Error('The original French chapter changed');

  const { separate, control } = await proofCopy(editor, author);
  const permit = control.disclosures[0]!;
  if (sample.id !== separate || chapter.catalogueId !== permit.catalogueId)
    throw new Error('The prepared control no longer matches this stack');
  async function withdraw() {
    const receipt = received(
      'withdraw contents',
      await author.hostedCatalogues({ id: permit.catalogueId }).$publish.post(
        {
          expectedRevisionId: control.structureRevisionId,
          expectedPublicationId: control.publicationRevisionId,
          occurrenceIds: [],
        },
        command('bell-withdraw'),
      ),
    );
    if (receipt.catalogueId !== permit.catalogueId || receipt.revisionId === control.publicationRevisionId)
      throw new Error('The withdrawal did not return a new release on the selected Book');
    return receipt;
  }
  async function revoke() {
    const receipt = received(
      'revoke disclosure',
      await author.posts({ id: permit.target.postId }).$revokeRevisionDisclosure.post(permit, command('bell-revoke')),
    );
    if (
      receipt.catalogueId !== permit.catalogueId ||
      receipt.disclosureId !== permit.disclosureId ||
      receipt.state !== 'revoked'
    )
      throw new Error('The permission was not revoked on the selected Book');
    return receipt;
  }
  if (pilot) {
    const { publication, selection } = pilot.bell;
    if (
      publication.id !== permit.catalogueId ||
      publication.structureRevisionId !== control.structureRevisionId ||
      publication.releaseRevisionId !== control.publicationRevisionId ||
      selection.occurrenceId !== control.chapters[0]!.occurrenceId ||
      !sameBookBody(selection.body, permit.target)
    )
      throw new Error('The current chapter differs from the writer receipt');
    const reader = await pilot.save();
    if (prepared !== (await manifest.text())) throw new Error('The original manifest changed');
    const replacement = await withdraw();
    console.info('The writer confirmed withdrawal. Checking current contents and the old release.');
    await reader.withdrawn(replacement.revisionId);
    if (prepared !== (await manifest.text())) throw new Error('The original manifest changed');
    await revoke();
    console.info('The writer confirmed revocation. Checking public access and a new sign-in.');
    await reader.revoked();
  } else if (action === 'withdraw') {
    const receipt = await withdraw();
    console.info({ operation: 'withdraw', catalogueId: receipt.catalogueId, revisionId: receipt.revisionId });
  } else if (action === 'revoke') {
    const receipt = await revoke();
    console.info({ operation: 'revoke', catalogueId: receipt.catalogueId, state: receipt.state });
  }
}

const [action, ...extra] = Bun.argv.slice(2);
if (extra.length || (action !== 'prepare' && action !== 'withdraw' && action !== 'revoke' && action !== verify))
  throw new Error('Use books:pilot prepare, withdraw, revoke or verify-withdraw-revoke');
if (action === verify) {
  try {
    await main(action);
  } catch {
    // Native failures may include private data. Preserve the last completed stage only.
    console.error('Pilot verification stopped. Inspect the last completed stage before starting a fresh export.');
    process.exitCode = 1;
  }
} else await main(action);

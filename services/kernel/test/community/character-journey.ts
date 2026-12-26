import type { Account, Command, CommunityDriver } from '../../../../specs/community-driver.ts';
import type { StatementInput, Subject } from '../../../../specs/semantic-driver.ts';
import classics from '../../../../fixtures/literature/classics.json';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';

export const aliasProperty = 'schema:alternateName';

export async function characterRequest<T>(driver: CommunityDriver, command: Command, status = 200): Promise<T> {
  const response = await driver.request({
    ...(command.method === 'GET' ? {} : { key: JSON.stringify(crypto.randomUUID()) }),
    ...command,
  });
  if (response.status !== status) {
    throw new Error(
      `${command.method} ${command.path} expected ${status}, got ${response.status}: ${await response.text()}`,
    );
  }
  return response.json() as Promise<T>;
}

function fixture(pair: number) {
  const book = classics.works.find((work) => work.key === (pair === 0 ? 'dream-of-the-red-chamber' : 'war-and-peace'))!;
  const character = book.characters[0]!;
  return { book, character };
}

function cited(property: string, content: StatementInput['value']['content'], url: string): StatementInput {
  return {
    property: { id: property },
    value: { type: 'value', content },
    references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: url } }] }],
  };
}

export function aliasFact(name: string, pair = 0) {
  return cited(aliasProperty, { language: 'en', text: name }, fixture(pair).book.source);
}

/** The reader can follow either direction before anyone creates a Realm. */
export async function createCharacterWork(driver: CommunityDriver, contributor: Account, pair = 0) {
  const { book, character } = fixture(pair);
  const create = async (body: unknown) =>
    (
      await characterRequest<{ subject: Subject }>(
        driver,
        {
          actor: contributor,
          method: 'POST',
          path: '/v1/subjects',
          body,
        },
        201,
      )
    ).subject;
  const subject = await create({
    type: 'wd:Q95074',
    labels: character.label,
    statements: { [aliasProperty]: [aliasFact(pair === 0 ? 'Baoyu' : 'Natasha', pair)] },
  });
  const work = await create({
    type: 'schema:Book',
    labels: book.title,
    descriptions: book.descriptions,
    statements: {
      'schema:character': [cited('schema:character', subject.id, book.source)],
      'schema:inLanguage': [cited('schema:inLanguage', book.language, book.source)],
    },
  });
  return { characterId: subject.id, workId: work.id, statementId: subject.statements[aliasProperty]![0]!.id };
}

export async function readCharacter(
  driver: CommunityDriver,
  characterId: string,
  actor: Account | null = null,
  context: string = GLOBAL_CONTEXT,
  language = 'zh-Hant',
) {
  const query = new URLSearchParams({ context, language });
  return (
    await characterRequest<{ subject: Subject }>(driver, {
      method: 'GET',
      path: `/v1/subjects/${characterId}?${query}`,
      actor,
    })
  ).subject;
}

export async function selectStatement(
  driver: CommunityDriver,
  characterId: string,
  reviewer: Account,
  context: string,
  candidate: string,
  property = aliasProperty,
) {
  const path = `/v1/subjects/${characterId}`;
  const start = performance.now();
  await characterRequest(driver, {
    method: 'POST',
    path: `${path}/candidates/${candidate}:accept`,
    actor: reviewer,
    body: { context, expected_head: null },
  });
  const accepted = performance.now();
  const query = new URLSearchParams({ context, property });
  const list = await characterRequest<{ adoption: { head: number } | null }>(driver, {
    method: 'GET',
    path: `${path}/candidates?${query}`,
    actor: reviewer,
  });
  const listed = performance.now();
  await characterRequest(driver, {
    method: 'POST',
    path: `${path}:adopt`,
    actor: reviewer,
    body: {
      context,
      property,
      mode: 'replace',
      selection: [{ candidate, rank: 'preferred' }],
      expected_head: list.adoption?.head ?? null,
    },
  });
  return { acceptMs: accepted - start, listMs: listed - accepted, adoptMs: performance.now() - listed };
}

// This Community fixture provisions only the platform and content grants. Allow
// a second person to suggest evidence without sharing the Global review grant.
export async function grantCharacterContribution(driver: CommunityDriver, governance: Account, contributor: Account) {
  await characterRequest(
    driver,
    {
      actor: governance,
      method: 'POST',
      path: '/v1/grants',
      body: {
        resource: { route: 0, id: GLOBAL_CONTEXT },
        subject: { kind: 'account', id: contributor.id },
        actions: ['statement:propose'],
        valid: '(,)',
      },
    },
    201,
  );
}

export async function proposeAlias(driver: CommunityDriver, characterId: string, editor: Account, pair = 0) {
  return characterRequest<{ candidate: string; revision: number }>(
    driver,
    {
      method: 'POST',
      path: `/v1/subjects/${characterId}/candidates`,
      actor: editor,
      body: { statement: aliasFact(fixture(pair).character.label.en, pair) },
    },
    201,
  );
}

export async function correctCharacter(
  driver: CommunityDriver,
  characterId: string,
  editor: Account,
  reviewer: Account,
  pair = 0,
) {
  const { candidate } = await proposeAlias(driver, characterId, editor, pair);
  await selectStatement(driver, characterId, reviewer, GLOBAL_CONTEXT, candidate);
  return candidate;
}

import * as v from 'valibot';
import { hostedId } from '../../books/reader/native-api';
import {
  cardLimit,
  passageId,
  promptLimit,
  setNameLimit,
  type StudyCard,
  type Deck,
  type StudySet,
} from './study-deck';

const format = 'https://rezics.com/formats/study-set';
const member = v.strictObject({
  target: v.strictObject({ catalogueId: hostedId, publicationRevisionId: hostedId, id: hostedId }),
  prompt: v.pipe(
    v.string(),
    v.minLength(1),
    v.maxLength(promptLimit),
    v.check((text) => text === text.trim()),
  ),
});
const schema = v.pipe(
  v.strictObject({
    format: v.literal(format),
    version: v.literal(1),
    sourceAccountId: hostedId,
    name: v.pipe(v.string(), v.trim(), v.minLength(1), v.maxLength(setNameLimit)),
    retired: v.pipe(v.number(), v.safeInteger(), v.minValue(0), v.maxValue(cardLimit)),
    members: v.pipe(v.array(member), v.minLength(1), v.maxLength(cardLimit)),
  }),
  v.check(
    ({ members, retired }) =>
      members.length + retired <= cardLimit &&
      new Set(members.map((row) => passageId(row.target))).size === members.length,
  ),
);

export function studySetFile(reader: string, set: StudySet, cards: StudyCard[]) {
  const byKey = new Map(cards.map((card) => [passageId(card.target), card]));
  const members = set.keys.map((key) => {
    const { target, prompt } = byKey.get(key)!;
    return { target, prompt };
  });
  const file = v.parse(schema, {
    format,
    version: 1,
    sourceAccountId: reader,
    name: set.name,
    retired: set.retired,
    members,
  });
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export async function readSet(file: File, reader: string) {
  if (!file.size || file.size > 1024 * 1024) throw new Error('Invalid set file size');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const input: unknown = JSON.parse(text);
  if (
    !input ||
    typeof input !== 'object' ||
    !('members' in input) ||
    !Array.isArray(input.members) ||
    input.members.length > cardLimit
  )
    throw new Error('Invalid member count');
  const parsed = v.parse(schema, input, { abortEarly: true });
  return parsed.sourceAccountId === reader ? parsed : undefined;
}

export function compareSet(file: v.InferOutput<typeof schema>, deck: Deck) {
  const local = new Map(deck.cards.map((card) => [passageId(card.target), card.prompt]));
  const rows = file.members.map(({ target, prompt }) => {
    const key = passageId(target);
    const here = local.get(key);
    return { target, prompt, key, here, match: here === prompt };
  });
  const matches = rows.filter((row) => row.match).map((row) => row.key);
  const absent = rows.filter((row) => row.here === undefined);
  // Distinguish a missing bookmark even when its only peer exists outside the file.
  const peers = [...deck.cards, ...absent].map(({ target }) => ({ target }));
  // Put exceptions on the first page even when only the final member differs.
  rows.sort((a, b) => Number(a.match) - Number(b.match));
  return {
    name: file.name,
    retired: file.retired,
    rows,
    matches,
    peers,
    missing: absent.length,
    different: rows.length - absent.length - matches.length,
  };
}

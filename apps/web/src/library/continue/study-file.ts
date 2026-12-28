import * as v from 'valibot';
import { sameRange } from './study-window';
import { hostedId } from '../../books/reader/native-api';
import { cardLimit, passageId, studyCards, type StudyCard } from './study-deck';

const format = 'https://rezics.com/formats/study-cards';
const fileSchema = v.strictObject({
  format: v.literal(format),
  version: v.literal(1),
  sourceAccountId: hostedId,
  cards: v.pipe(
    studyCards,
    v.minLength(1),
    v.check((cards) =>
      cards.every(
        ({ reviews, misses, days }) =>
          reviews < Number.MAX_SAFE_INTEGER && misses <= reviews && (days ? reviews > misses : !reviews || misses > 0),
      ),
    ),
  ),
});

// The same closed schema projects the download and rejects foreign fields on input.
export function studyFile(reader: string, cards: StudyCard[]) {
  const file = v.parse(fileSchema, { format, version: 1, sourceAccountId: reader, cards });
  return new Blob([JSON.stringify(file)], { type: 'application/json' });
}

export async function readStudyFile(file: File, reader: string) {
  if (!file.size || file.size > 1024 * 1024) throw new Error('Invalid study file size');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  const input = JSON.parse(text) as unknown;
  if (
    typeof input !== 'object' ||
    !input ||
    !('cards' in input) ||
    !Array.isArray(input.cards) ||
    input.cards.length > cardLimit
  )
    throw new Error('Invalid study card count');
  const parsed = v.parse(fileSchema, input, { abortEarly: true });
  return parsed.sourceAccountId === reader ? parsed.cards : undefined;
}

export type Difference = { key: string; incoming: StudyCard; local?: StudyCard };

export function compareCards(cards: StudyCard[], file: StudyCard[]) {
  const localCards = new Map(cards.map((card) => [passageId(card.target), card]));
  const additions: Difference[] = [];
  const conflicts: Difference[] = [];
  for (const incoming of file) {
    const key = passageId(incoming.target);
    const local = localCards.get(key);
    if (!local) additions.push({ key, incoming });
    else if (
      local.prompt !== incoming.prompt ||
      !sameRange(local.range, incoming.range) ||
      local.due !== incoming.due ||
      local.days !== incoming.days ||
      local.reviews !== incoming.reviews ||
      local.misses !== incoming.misses
    )
      conflicts.push({ key, incoming, local });
  }
  return {
    rows: [...conflicts, ...additions],
    identical: file.length - additions.length - conflicts.length,
    additions: additions.map((row) => row.key),
  };
}

// Take the whole chosen record. Due dates are instants, never edit timestamps.
export function mergeCards(cards: StudyCard[], rows: Difference[], selected: Set<string>) {
  const chosen = rows.filter((row) => selected.has(row.key));
  const kept = cards.filter((card) => !selected.has(passageId(card.target)));
  const next = [...kept, ...chosen.map((row) => row.incoming)];
  const replace = cards.length - kept.length;
  return {
    next,
    first: chosen[0]?.incoming.target,
    add: chosen.length - replace,
    replace,
    kept: kept.length,
    excess: next.length - cardLimit,
  };
}

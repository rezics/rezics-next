import { parseCanonicalStoredDocument } from '@rezics/document';
import {
  compileChapter,
  decision,
  InvalidStoryBlock,
  start,
  storyMismatch,
  type StoryLocation,
  type StoryProgram,
  type Choice,
} from '@rezics/narrata';
import { routeOf } from '../route/route.ts';
import type { HostedLanguageSnapshotRow } from './hosted-chapter-languages.ts';
import { prepareHostedTarget } from './hosted-chapters-disclosure.ts';
import { HOSTED_PLACEMENT_LIMIT } from './contract/hosted-chapters-limits.ts';
import { type HostedChapterTarget, type HostedDependencies } from './hosted-chapters-model.ts';
import { sameHostedTarget } from './hosted-target.ts';
import type { ReadContext } from './model.ts';
import { ContentNotFoundError } from './command-errors.ts';

export type GamebookProblem = Readonly<
  StoryLocation & {
    reason: 'missing_entry' | 'empty_entry' | 'invalid_choice' | 'missing_destination' | 'translation_mismatch';
    occurrenceId: string;
    destinationId?: string;
    language?: string;
  }
>;

export class InvalidGamebookError extends Error {
  constructor(readonly problem: GamebookProblem) {
    super('Invalid Gamebook release');
    this.name = 'InvalidGamebookError';
  }
}

export type GamebookChapter = Readonly<{ occurrenceId: string; target: HostedChapterTarget }>;
export type GamebookMembership = (ids: string[]) => Promise<ReadonlySet<string>>;

async function readProgram(
  deps: HostedDependencies,
  context: ReadContext,
  chapter: GamebookChapter,
  language?: string,
): Promise<StoryProgram> {
  // This path is opt-in. Use the author's exact body disclosure, including the closing
  // native authority check. Never substitute a draft head, a title or a linked Post.
  const retained = await prepareHostedTarget(deps, chapter.target, context);
  const body = await retained?.final();
  if (!body?.canonicalBytes) throw new ContentNotFoundError();
  const document = parseCanonicalStoredDocument(Buffer.from(body.canonicalBytes, 'base64').toString('utf8'));
  if (!document) throw new ContentNotFoundError();
  try {
    const { choices, variants } = compileChapter(document);
    return { choices, variants };
  } catch (error) {
    if (!(error instanceof InvalidStoryBlock)) throw error;
    throw new InvalidGamebookError({
      reason: 'invalid_choice',
      ...error.location,
      occurrenceId: chapter.occurrenceId,
      ...(language ? { language } : {}),
    });
  }
}

export async function requireGamebookEntry(entryId: string, membership: GamebookMembership) {
  if (!(await membership([entryId])).has(entryId))
    throw new InvalidGamebookError({ reason: 'missing_entry', occurrenceId: entryId });
}

async function checkDestinations(choices: readonly Choice[], occurrenceId: string, membership: GamebookMembership) {
  const destinations = new Map<string, StoryLocation>();
  for (const choice of choices) {
    for (const { outcome, id: optionId } of choice.options) {
      if (outcome.kind !== 'goto' && outcome.kind !== 'call') continue;
      const location = { choicePointId: choice.choicePointId, optionId };
      if (routeOf(outcome.occurrenceId) !== routeOf(occurrenceId))
        throw new InvalidGamebookError({
          reason: 'missing_destination',
          occurrenceId,
          destinationId: outcome.occurrenceId,
          ...location,
        });
      if (!destinations.has(outcome.occurrenceId)) destinations.set(outcome.occurrenceId, location);
    }
  }
  const ids = [...destinations.keys()];
  for (let offset = 0; offset < ids.length; offset += HOSTED_PLACEMENT_LIMIT) {
    const batch = ids.slice(offset, offset + HOSTED_PLACEMENT_LIMIT);
    const admitted = await membership(batch);
    for (const destinationId of batch)
      if (!admitted.has(destinationId))
        throw new InvalidGamebookError({
          reason: 'missing_destination',
          occurrenceId,
          destinationId,
          ...destinations.get(destinationId),
        });
  }
}

/** Keep one canonical program and one alternative in memory. The candidate's
 * canonical pass owns destination membership. Its language pass must reproduce
 * every executable choice, in order, even when the default key is on another page. */
export async function validateGamebookChapters(
  deps: HostedDependencies,
  context: ReadContext,
  chapters: readonly GamebookChapter[],
  languages: readonly HostedLanguageSnapshotRow[],
  canonical?: Readonly<{ entryId: string; membership: GamebookMembership }>,
) {
  const alternatives = new Map<string, HostedLanguageSnapshotRow[]>();
  for (const row of languages) {
    const list = alternatives.get(row.occurrenceId) ?? [];
    list.push(row);
    alternatives.set(row.occurrenceId, list);
  }
  for (const chapter of chapters) {
    const { occurrenceId } = chapter;
    const others = alternatives.get(occurrenceId) ?? [];
    alternatives.delete(occurrenceId);
    if (!canonical && !others.length) continue;
    const program = await readProgram(deps, context, chapter);
    const { choices } = program;
    if (canonical) {
      if (occurrenceId === canonical.entryId) {
        const opening = decision(program, start(occurrenceId));
        if (opening.status !== 'choose')
          throw new InvalidGamebookError({
            reason: 'empty_entry',
            occurrenceId,
            ...(opening.choice && { choicePointId: opening.choice.choicePointId }),
          });
      }
      await checkDestinations(choices, occurrenceId, canonical.membership);
    }
    for (const row of others) {
      if (sameHostedTarget(chapter.target, row.target)) continue;
      const mismatch = storyMismatch(program, await readProgram(deps, context, row, row.language));
      if (mismatch)
        throw new InvalidGamebookError({
          reason: 'translation_mismatch',
          occurrenceId,
          language: row.language,
          ...mismatch,
        });
    }
  }
  if (alternatives.size) throw new ContentNotFoundError();
}

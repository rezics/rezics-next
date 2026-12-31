import type { ReviewedSubjectRead } from '../../api/import-client.ts';
import type { BatchCommand, ReviewedGameBinding } from '@rezics/definitions/bulk';
import { commandKey, sourceDigest } from '@rezics/conversion/support';
import { GLOBAL_CONTEXT, type PublicBulkClient } from '../../api/public-bulk-client.ts';
import { sameStatementProvenance } from '../../runtime/statement-provenance.ts';
import { sendDurableAdopt, sendSealedShowcaseAction, showcaseReviewActionKey } from './showcase-adoption.ts';
import {
  showcaseSourceMatches,
  type CrossMediaPort,
  type ShowcaseRecord,
  type ShowcaseReviewPort,
} from './showcase-contract.ts';
import {
  publicStatements,
  publicValueStatementCites,
  publicValueStatementMatches,
  readCurrentCandidatePages,
  relationSlot,
  selectedStatementOnPublicRead,
} from './showcase-current-reads.ts';
import type { ShowcaseJournal } from './showcase-journal.ts';

// These are separate editorial assertions supported by the named publisher listings.
// No classification is inferred by the VNDB converter or by the presence of a VNDB id.
const examples = new Map([
  ['v2002', 'https://store.steampowered.com/app/412830/STEINSGATE/'],
  ['v4', 'https://store.steampowered.com/app/324160/CLANNAD/'],
]);
const property = 'schema:genre';

export type ShowcaseGameGenre = {
  work: string;
  subjectId: string;
  genreId: string;
  citation: string;
  status: 'published' | 'withheld';
};

export type ShowcaseGameReview = {
  journal: ShowcaseJournal;
  publicClient: PublicBulkClient;
  review: ShowcaseReviewPort & Pick<CrossMediaPort, 'batch' | 'fence'>;
};

type Publication = ShowcaseGameReview & {
  records: readonly ShowcaseRecord[];
  genreId: string;
  onPublished?(read: ReviewedSubjectRead): void;
};
type Proposal = Extract<BatchCommand, { op: 'propose' }>;

async function publishExample(input: Publication, record: ShowcaseRecord, example: ShowcaseGameGenre) {
  const { publicClient } = input;
  const { work, subjectId, genreId, citation } = example;
  const workIdentity = async () => {
    const { subject } = await publicClient.readSubject(subjectId, undefined, 'after-adoption');
    if (subject.id !== subjectId || subject.type !== 'schema:VideoGame' || subject.context !== GLOBAL_CONTEXT)
      return false;
    const ids = (subject.statements?.['wdt:P3180'] ?? []).filter((row) => row.rank !== 'deprecated');
    return (
      ids.length > 0 &&
      ids.every(
        (row) =>
          publicValueStatementMatches(row, 'wdt:P3180', work) &&
          publicValueStatementCites(row, 'wdt:P3180', record.sourceUri!),
      )
    );
  };
  if (!record.sourceUri || !(await workIdentity())) return false;

  const source = {
    source: 'rezics_showcase_game_genre',
    external_id: `${work}/visual-novel`,
    record_revision: '1',
    converter_revision: 'showcase-game-genre@1',
    field_group: 'facts' as const,
    digest: sourceDigest({ work, member: 'visual-novel', citation }),
  };
  const command: Proposal = {
    op: 'propose',
    subject: subjectId,
    source,
    key: commandKey([source.source, source.external_id, subjectId, genreId, source.digest]),
    statement: {
      property: { id: property },
      value: { type: 'value', content: genreId },
      references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: citation } }] }],
    },
  };
  const live = async () => {
    const choices = await publicClient.readGameGenres!();
    const row = choices.filter((choice) => choice.member === 'visual-novel');
    return row.length === 1 && row[0]!.id === genreId && (await workIdentity());
  };
  return publishGameAssertion(input, command, genreId, live, input.onPublished);
}

/** Reuse the source candidate if it exists. Journal editorial actions independently of transport receipts. */
async function publishGameAssertion(
  input: ShowcaseGameReview,
  command: Proposal,
  value: string,
  verify: () => Promise<boolean>,
  onPublished?: (read: ReviewedSubjectRead) => void,
) {
  const { publicClient, review, journal } = input;
  const { source, subject: subjectId, statement } = command;
  const property = statement.property.id;
  const slot = relationSlot(statement);
  const live = async () => {
    if (!(await verify())) return false;
    const fence = await review.fence({ source: source.source, externalId: source.external_id, fieldGroup: 'facts' });
    return !fence.fenced && fence.securityRevision === null;
  };
  if (!(await live())) return false;
  const response = (await review.batch({ commands: [command] })).results[0];
  if (!response || response.key !== command.key || !('value' in response) || !('candidate' in response.value))
    return false;
  const candidate = response.value.candidate;
  const verified = async () => {
    const page = await readCurrentCandidatePages(review, subjectId, property, {
      journal,
      ...(slot ? { slot } : {}),
      intent: command.key,
    });
    const row = page.candidates.find((entry) => entry.id === candidate);
    if (
      !page.complete ||
      !row ||
      row.retracted ||
      row.decision === 'rejected' ||
      !showcaseSourceMatches(row.source, source) ||
      !sameStatementProvenance(row.statement, command.statement)
    )
      return null;
    return { row, adoption: page.adoption };
  };
  const state = await verified();
  if (!state) return false;
  // Do not overwrite another editor's adoption, including an explicit withdrawal.
  if (!state.adoption) {
    const action = showcaseReviewActionKey('accept', candidate, command.key);
    if (state.row.decision !== 'accepted' || journal.action(action)?.state === 'prepared') {
      const body = { context: GLOBAL_CONTEXT, expected_head: state.row.head };
      const accepted = await sendSealedShowcaseAction({
        journal,
        action,
        body,
        refusalDisposition: (code) => (code?.startsWith('review-http-4') ? 'refused' : 'retry'),
        send: (sealed, key) => review.acceptReviewedCandidate(subjectId, candidate, sealed as typeof body, key),
      });
      if (accepted.status !== 'sent' && accepted.status !== 'acknowledged') return false;
    }
  }
  const adopted = await sendDurableAdopt({
    journal,
    review,
    subjectId,
    property,
    intent: command.key,
    plan: async () => {
      const current = await verified();
      if (!current || current.row.decision !== 'accepted' || current.adoption || !(await live())) return null;
      return {
        planned: {
          context: GLOBAL_CONTEXT,
          property,
          ...slot,
          mode: 'replace',
          expected_head: null,
          selection: [{ candidate, rank: 'normal' }],
        },
        current: null,
      };
    },
  });
  if (adopted.status !== 'complete' || !(await live())) return false;
  const read = await publicClient.readSubject(subjectId, undefined, 'after-adoption');
  const matches = (statement: unknown) =>
    publicValueStatementMatches(statement, property, value) &&
    selectedStatementOnPublicRead(statement, command.statement, candidate);
  if (read.subject.id !== subjectId || read.subject.type !== 'schema:VideoGame') return false;
  if (publicStatements(read, property).some(matches)) {
    onPublished?.(read);
    return true;
  }
  if (!slot) return false;
  // High-fanout work pages can truncate the classification list.
  let cursor: string | undefined;
  for (let page = 0; page < 16 && publicClient.readSubjectRelations; page++) {
    const result = await publicClient.readSubjectRelations(subjectId, property, cursor);
    if (result.statements.some(matches)) {
      onPublished?.(read);
      return true;
    }
    if (!result.next || cursor === result.next) break;
    cursor = result.next;
  }
  return false;
}

export async function publishShowcaseGameGenres(input: Publication): Promise<ShowcaseGameGenre[]> {
  const attempts: ShowcaseGameGenre[] = [];
  for (const record of input.records) {
    if (
      record.provider !== 'vndb' ||
      record.kind !== 'work' ||
      record.nativeType !== 'schema:VideoGame' ||
      !record.subjectId
    )
      continue;
    const citation = examples.get(record.sourceKey);
    if (!citation) continue;
    const example: ShowcaseGameGenre = {
      work: record.sourceKey,
      subjectId: record.subjectId,
      genreId: input.genreId,
      citation,
      status: 'withheld',
    };
    if (input.publicClient.readGameGenres && (await publishExample(input, record, example)))
      example.status = 'published';
    attempts.push(example);
  }
  return attempts;
}

/** The original game's Bangumi record explicitly links to this VNDB work. The dump alone
 * cannot approve any additional pairs. See docs/graph.md for the reviewed sources. */
export const showcaseGamePair = { bangumiId: '3154', vndbId: 'v2002' } as const;

export async function publishShowcaseGameIdentity(
  input: ShowcaseGameReview,
  subjectId: string,
  bangumi: Proposal,
  vndb: Proposal,
): Promise<ReviewedGameBinding> {
  const { bangumiId, vndbId } = showcaseGamePair;
  const live = async () => {
    const { subject } = await input.publicClient.readSubject(subjectId, undefined, 'after-create');
    return subject.id === subjectId && subject.type === 'schema:VideoGame' && subject.context === GLOBAL_CONTEXT;
  };
  const checks = [
    [bangumi, 'bangumi_cross_media', 'wdt:P5732', bangumiId, 'https://bgm.tv/subject/3154'],
    [vndb, 'vndb_cross_media', 'wdt:P3180', vndbId, 'https://vndb.org/v2002.' + vndb.source.record_revision],
  ] as const;
  for (const [command, alias, property, id, citation] of checks) {
    if (
      command.subject !== subjectId ||
      command.source.source !== alias ||
      command.source.external_id !== id ||
      command.source.field_group !== 'facts' ||
      command.statement.property.id !== property ||
      command.statement.value.type !== 'value' ||
      command.statement.value.content !== id ||
      !command.statement.references.some((reference) =>
        reference.parts.some(
          (part) => part.property.id === 'schema:url' && part.value.type === 'value' && part.value.content === citation,
        ),
      )
    )
      throw new Error('Unverified showcase game identity proposal');
  }
  for (const [proposal, , property, id] of checks) {
    // Use the original converter statement and envelope. The native source candidate index
    // coalesces the subsequent ordinary VNDB proposal without another identity candidate.
    const command = {
      ...proposal,
      key: commandKey(['reviewed-game', subjectId, proposal.key, sourceDigest(proposal)]),
    };
    if (!(await publishGameAssertion(input, command, id, live)))
      throw new Error('Reviewed game identifier not public: ' + property);
  }
  return { subjectId, bangumiId, vndbId };
}

import { Type as t } from 'typebox';
import type { AgentAccess } from './host-approval.ts';
import { AgentError, closed, tool } from './runtime.ts';
import { subjectRole } from './subject-meaning.ts';

// Cross-product distinctions that no single property definition or OpenAPI response expresses.
// Follow the current release and the reader's actual evidence for the values of a specific record.
interface Concept {
  fields: string[];
  unit: string;
  evidence: string;
  unknown: string;
  readers: string[];
  subjectType?: string;
}

const concepts = {
  work: {
    fields: ['schema:Book', 'workId'],
    subjectType: 'schema:Book',
    unit: 'One work, separate from the editions in which it appears.',
    evidence:
      'Follow released links from the exact edition to its work. Group alternatives only by a verified work ID.',
    unknown: 'Identical titles, authors or cover art cannot establish a shared identity.',
    readers: ['subject_inspect', 'subject_links', 'subject_relation_meaning', 'library_books'],
  },
  edition: {
    fields: ['bf:Instance', 'schema:exampleOfWork', 'versionSubjectId'],
    subjectType: 'bf:Instance',
    unit: 'One edition with its own language, holdings and reading history.',
    evidence: 'A session on a work may name the edition. Check that explicit association as well as direct sessions.',
    unknown: 'Finishing a work or one translation cannot establish a start on a different edition.',
    readers: ['subject_compare', 'subject_links', 'library_books', 'library_book_sessions'],
  },
  ownership: {
    fields: ['owned', 'holdings', 'copyId'],
    unit: 'One holding of the exact Subject. Several Copies can coexist.',
    evidence: 'Check active owned Copies. A saved link, label, plan, rating or completed session is independent.',
    unknown:
      'Possession does not establish purchase or permission to open the content. An unavailable read leaves ownership unknown.',
    readers: ['library_book_holdings', 'library_copies', 'library_copy_get'],
  },
  purchase: {
    fields: ['purchase', 'purchased'],
    unit: 'An owner-supplied acquisition answer per Copy, summarized over live owned Copies of one Subject.',
    evidence:
      'One purchased answer establishes true. False requires a complete check with no purchased or unanswered Copies. No owned Copies also yields false.',
    unknown:
      'An unanswered Copy keeps the summary unknown unless another confirms purchase. Never infer the answer from price, source or payment activity.',
    readers: ['library_books', 'library_book_holdings', 'library_copy_get'],
  },
  progress: {
    fields: ['state', 'started', 'read', 'sessionId', 'completedAt'],
    unit: 'A chosen Subject status and each reading session are independent.',
    evidence:
      'A finished work can have an active reread. Use the session ID, its recorded mode and units to interpret progress. Check every relevant page.',
    unknown:
      'Unstarted means no recorded start after a complete admitted check. Missing history cannot establish that the person has never read a book.',
    readers: [
      'library_profile',
      'library_books',
      'library_progress_for_subject',
      'library_progress_get',
      'library_diary',
    ],
  },
  label: {
    fields: ['labelId', 'assignmentId', 'subjectId'],
    unit: 'One private Library label and its separate assignments to exact Subjects.',
    evidence:
      'Check the label ID and each assignment ID and revision. An assignment can exist without a status. Moving selected assignments does not imply moving the entire label.',
    unknown:
      'Similar names do not establish identity. A missing label on a partial page cannot establish absence.',
    readers: ['library_labels', 'library_label_assignments', 'library_label_consolidation_result'],
  },
  rating: {
    fields: ['questionId', 'populationId', 'scoreQuestion', 'personalScore', 'mean', 'units', 'audience'],
    unit: 'One vote on a shared question or one aggregate for a specific target, question and population.',
    evidence:
      'Check the scale, population and freshness. Aggregates use stored units. The standard question has two units per point. Its published Global figure already uses 0–10. Shelf personalScore refers to the standard question.',
    unknown:
      'A hidden vote can count in an aggregate. A missing or withheld figure cannot establish a zero score or an empty population.',
    readers: [
      'rating_question',
      'rating_populations',
      'rating_aggregate',
      'rating_figure',
      'rating_own_votes',
      'library_entry_ordered',
    ],
  },
  personalCriterion: {
    fields: ['questionId', 'targetId', 'units', 'targetChanged'],
    unit: 'One private question about a work, with one personal answer per original work.',
    evidence:
      'Match the question ID and meaning across works. Answers use integer units from 0 to 10. Retiring a question preserves earlier answers. Personal criteria stay outside shared aggregates.',
    unknown:
      'Zero is an answer. Cleared, unanswered and unavailable are separate states. A changed target needs review before reuse.',
    readers: ['rating_personal_directory', 'rating_personal_work', 'rating_personal_answers', 'rating_personal_compare'],
  },
  readingReport: {
    fields: ['cohort', 'comparison', 'repetition', 'purchased', 'match', 'scores'],
    unit: 'One page in a year and cohort. Completed sessions count rereads. The owned cohort counts distinct Subjects.',
    evidence:
      'Keep one selection and revision through the last page. A journal assessment belongs to one finish. A score comparison uses a counted standard work vote and the published Global mean. Matching an edition link still requires a separate read of the holdings.',
    unknown:
      'Uncertain dates can leave repetition unknown. Missing comparisons do not imply agreement with the mean.',
    readers: ['reading_report', 'rating_own_votes', 'rating_figure'],
  },
  series: {
    fields: ['recorded', 'unrecorded', 'ordinal', 'gap'],
    unit: 'One verified series placement and the separate records for that work and its editions.',
    evidence:
      'A status, recorded start or owned Copy counts as recorded, including a plan without a start. A gap cites two known boundaries.',
    unknown:
      'A jump in numbering cannot supply a missing title. Preserve ties and unknown placement. An incomplete check cannot establish an absent record.',
    readers: ['reading_series', 'reading_series_proposal', 'subject_links'],
  },
  warnings: {
    fields: ['avoid', 'noWarnings', 'warningSource', 'missing'],
    unit: 'Reports and creator declarations about one book.',
    evidence:
      'A matching warning rules out a candidate. Only an explicit no-warning declaration or qualifying explicit reports can clear an avoidance filter.',
    unknown:
      'No reports and a list of unrelated warnings both leave an omitted warning unconfirmed. Never promise a safe outcome.',
    readers: ['reading_choices'],
  },
  chapter: {
    fields: ['schema:Chapter', 'rezics:chapter', 'occurrenceId', 'targetRevisionId'],
    subjectType: 'schema:Chapter',
    unit: 'A chapter identity, a placement and a version of its text answer different questions.',
    evidence:
      'For a quotation retain the exact publication, placement, language, target revision and text range. For order count placements, including repeats.',
    unknown:
      'A repeated placement alone cannot establish a different chapter, identical text or access to another version.',
    readers: ['subject_links', 'subject_relation_meaning', 'studio_placement', 'studio_languages', 'studio_document'],
  },
  occurrence: {
    fields: ['collectionId', 'memberId', 'occurrenceId'],
    unit: 'One position in a curated list, with its own ID and curator note.',
    evidence:
      'Use the saved order to distinguish repeated targets. A filtered Subject result can collapse multiple positions. Preserve the approved list revision and occurrence IDs.',
    unknown:
      'An unavailable target can leave an owner-visible position. Do not reconstruct a withheld target from neighboring entries.',
    readers: ['collection_get', 'collection_member_list', 'collection_member_get', 'collection_structure_history'],
  },
  statement: {
    fields: ['propertyId', 'statementId', 'context', 'release', 'somevalue', 'novalue'],
    unit: 'A claim in one context and revision, interpreted under its Definitions release.',
    evidence:
      'Read the property, direction, qualifiers and selection at that release. A recorded no-value claim is distinct from an explicitly unknown value.',
    unknown:
      'A field missing from a preview may be omitted, suppressed or unresolved. Check the full admitted evidence before drawing a conclusion.',
    readers: ['subject_inspect', 'subject_describe', 'subject_relation_meaning', 'subject_revision'],
  },
  citation: {
    fields: ['reference', 'revisionId', 'publicationId', 'sourceSha256'],
    unit: 'One cited source version and the claim it supports.',
    evidence:
      'Check the exact target and source version. Compare the current version separately. Keep each citation with its claim when editing.',
    unknown:
      'A changed or inaccessible reference does not prove the statement false. A private source may be unavailable to the publication audience.',
    readers: ['knowledge_reference', 'knowledge_public_reference', 'knowledge_backlinks', 'knowledge_prepare_repair'],
  },
  page: {
    fields: ['pageId', 'blogEnabled', 'classification', 'policyRevision'],
    unit: 'One publisher and its audience, team and local classification. A Blog can be enabled on that Page.',
    evidence:
      'Use the Page ID to read its current fields. Match choices by option ID within that Page and recheck the policy revision before filing.',
    unknown:
      'A shared label cannot establish a shared option across publishers. A disabled Blog can still have a visible Page.',
    readers: ['page_read', 'page_manage', 'page_mine'],
  },
  blog: {
    fields: ['pageId', 'articleId', 'slug', 'headRevisionId', 'revisionId', 'current', 'scheduled'],
    unit: 'One article or site page with immutable revisions and a separate publication decision.',
    evidence:
      'Read the intended revision in the desk. Compare its ID with the current or scheduled selection and the published response under the intended viewer.',
    unknown:
      'A saved draft can be newer than the public version. An unlisted article can be absent from the archive and readable at its exact address.',
    readers: ['blog_entries', 'blog_entry', 'blog_articles', 'blog_revisions', 'blog_draft'],
  },
  coverage: {
    fields: ['next', 'nextCursor', 'checkpoint', 'through', 'end'],
    unit: 'One scoped observation with a particular viewer, selection, order and continuation.',
    evidence:
      'Follow the indicated continuation even after an empty page. Commit a checkpoint only for reviewed results and preserve the last completed boundary.',
    unknown:
      'A blocked read, missing history or changed selection can require resync. A current head cannot reconstruct every intervening edit.',
    readers: ['changes_check', 'rule_preview', 'continuity_status'],
  },
} satisfies Record<string, Concept>;

const terms = Object.keys(concepts) as (keyof typeof concepts)[];

export function meaningTool(available: () => readonly { name: string; access: AgentAccess }[]) {
  return tool(
    'rezics_meaning',
    'Explain a business term and what would count as evidence. Omit arguments to list terms, pass field for exact matches across domains, or term for its meaning and enabled readers. Works offline.',
    t.Object(
      {
        field: t.Optional(t.String({ minLength: 1, maxLength: 128 })),
        term: t.Optional(t.Enum(terms)),
      },
      closed,
    ),
    ({ field, term }) => {
      if (field && term) throw new AgentError('Choose one field or one term.');
      if (!term)
        return {
          terms: terms.flatMap((key) => {
            const { fields, unit } = concepts[key];
            return !field || fields.includes(field) ? [{ term: key, fields, unit }] : [];
          }),
        };
      const { readers, subjectType, ...meaning }: Concept = concepts[term];
      return {
        term,
        ...meaning,
        ...(subjectType && { subjectType, role: subjectRole(subjectType) }),
        readers: available().filter(({ name }) => readers.includes(name)),
        scope: 'guidance_only',
      };
    },
    'local',
  );
}

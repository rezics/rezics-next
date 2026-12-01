import { parsePersonCapture, reviewCrossProviderNames, type PersonConflictRequest } from './cross-provider-conflict.ts';
import { DumpInputError } from '../../providers/dumps/dump-input.ts';
import { OPEN_LIBRARY_EDITION_KEY } from './plan-comparison-diff.ts';
import { reviewEditionPageCount } from './plan-edition-review.ts';
import { compareEditionCandidates, PlanComparison, PlanComparisonFailure } from './plan-comparison.ts';
import {
  ComparisonStoreFailure,
  DEFAULT_COMPARISON_PAGE,
  MAX_COMPARISON_PAGE,
  isComparisonKind,
  validComparisonRecordKey,
  type ComparisonKind,
  type ComparisonPlan,
} from './plan-comparison-store.ts';
import { normalizeApiOrigin, SourceDestinationError } from '../../runtime/source-destination.ts';

const MAX_ARGUMENTS_WITH_COMMAND = 64;
const MAX_ARGUMENT_BYTES = 4096;
const MAX_TOTAL_ARGUMENT_BYTES = 16_384;
const USAGE = [
  'Usage: rezics-import compare --left <preview-dir> --right <preview-dir>',
  '       [--output-dir <path>] [--page only-left|only-right|changed|unchanged|skipped|unavailable]',
  '       [--limit 1..100] [--cursor <opaque-cursor>] [--record <native-record-key>] [--json]',
  '       rezics-import compare --comparison-dir <path> [--page ...] [--record ...] [--json]',
  '       rezics-import compare --preview-dir <completed-openlibrary-preview> --record <edition-key> --with-edition <edition-key> [--json]',
  '       Add --state <sqlite-path> --api <https-origin> to review the public page count for one Open Library Edition --record.',
  '       rezics-import compare --bangumi-person <source/generation/person:N> --vndb-person <source/generation/sN>',
  '       --state <sqlite-path> --api <https-origin> [--json]',
  '       rezics-import compare --help',
  'Pages default to 20 rows. Preview comparison is local and offline by default. Public review uses read-only requests, never imports, and never writes import state.',
].join('\n');

export type CompareCliResult = Readonly<{ code: number; stdout: string; stderr: string; openHandles: number }>;
export type CompareCliOptions = Readonly<{
  signal?: AbortSignal;
  fetch?: typeof fetch;
  testOrigin?: string;
}>;

export type ParsedCompareArgs = Readonly<{
  left?: string;
  right?: string;
  outputDir?: string;
  comparisonDir?: string;
  page?: ComparisonKind;
  limit?: number;
  cursor?: string;
  record?: string;
  editionReview?: { state: string; api: string; record: string };
  editionPair?: { previewDir: string; record: string; other: string };
  personReview?: PersonConflictRequest;
  json: boolean;
}>;

class UsageFailure extends PlanComparisonFailure {
  constructor(message: string) {
    super(message, 2);
  }
}

function boundedArguments(argv: readonly string[]): void {
  if (!Array.isArray(argv) || argv.length + 1 > MAX_ARGUMENTS_WITH_COMMAND)
    throw new UsageFailure('Comparison arguments exceed the supported count.');
  let totalBytes = Buffer.byteLength('compare', 'utf8');
  for (const argument of argv) {
    if (typeof argument !== 'string' || argument.length > MAX_ARGUMENT_BYTES || argument.includes('\0'))
      throw new UsageFailure('Comparison arguments exceed the supported size.');
    totalBytes += Buffer.byteLength(argument, 'utf8');
    if (totalBytes > MAX_TOTAL_ARGUMENT_BYTES)
      throw new UsageFailure('Comparison arguments exceed the supported size.');
  }
}

export function parseCompareArgs(argv: readonly string[]): ParsedCompareArgs | 'help' {
  boundedArguments(argv);
  if (argv.length === 1 && argv[0] === '--help') return 'help';
  const values = new Map<string, string>();
  const valueFlags = new Set([
    '--left',
    '--right',
    '--output-dir',
    '--comparison-dir',
    '--preview-dir',
    '--page',
    '--limit',
    '--cursor',
    '--record',
    '--with-edition',
    '--state',
    '--api',
    '--bangumi-person',
    '--vndb-person',
  ]);
  let json = false;
  for (let index = 0; index < argv.length; index++) {
    const flag = argv[index]!;
    if (flag === '--json') {
      if (json) throw new UsageFailure('Comparison flags cannot be repeated.');
      json = true;
      continue;
    }
    if (!valueFlags.has(flag) || values.has(flag))
      throw new UsageFailure('Unknown, import-only or repeated comparison flag.');
    const value = argv[++index];
    if (value === undefined || value.length === 0 || value.startsWith('--'))
      throw new UsageFailure(`Comparison flag ${flag} requires one value.`);
    values.set(flag, value);
  }

  const previewDir = values.get('--preview-dir');
  const otherEdition = values.get('--with-edition');
  const record = values.get('--record');
  if (previewDir !== undefined || otherEdition !== undefined) {
    if (!previewDir?.trim() || previewDir === '-' || !record || !otherEdition || values.size !== 3)
      throw new UsageFailure('Edition candidate comparison requires only --preview-dir, --record and --with-edition.');
    return { json, editionPair: { previewDir, record, other: otherEdition } };
  }

  const comparisonDir = values.get('--comparison-dir');
  const left = values.get('--left');
  const right = values.get('--right');
  if (values.has('--bangumi-person') || values.has('--vndb-person')) {
    const state = values.get('--state');
    const api = values.get('--api');
    const bangumi = parsePersonCapture('bangumi', values.get('--bangumi-person') ?? '');
    const vndb = parsePersonCapture('vndb', values.get('--vndb-person') ?? '');
    if (!state?.trim() || state === '-' || !api || !bangumi || !vndb || values.size !== 4)
      throw new UsageFailure(
        'Person comparison requires two exact source/generation/record addresses, an importer SQLite file and an API origin.',
      );
    return { json, personReview: { state, api, captures: [bangumi, vndb] } };
  }

  if (comparisonDir) {
    if (left || right || values.has('--output-dir'))
      throw new UsageFailure(
        '--comparison-dir reopens a retained comparison and cannot be combined with plan acquisition flags.',
      );
    if (!comparisonDir.trim() || comparisonDir === '-')
      throw new UsageFailure('--comparison-dir must be a caller-owned directory.');
  } else {
    if (!left || !right) throw new UsageFailure('Comparison requires --left and --right preview directories.');
    if (!left.trim() || left === '-' || !right.trim() || right === '-')
      throw new UsageFailure('Comparison plan directories are invalid.');
  }
  const outputDir = values.get('--output-dir');
  if (outputDir !== undefined && (!outputDir.trim() || outputDir === '-'))
    throw new UsageFailure('--output-dir must be a caller-owned directory.');
  const page = values.get('--page');
  if (page !== undefined && !isComparisonKind(page))
    throw new UsageFailure('--page must be only-left, only-right, changed, unchanged, skipped or unavailable.');
  const limitValue = values.get('--limit');
  let limit: number | undefined;
  if (limitValue !== undefined) {
    if (!/^(?:[1-9][0-9]{0,2})$/u.test(limitValue))
      throw new UsageFailure('--limit must be an integer from 1 through 100.');
    limit = Number(limitValue);
    if (limit > MAX_COMPARISON_PAGE) throw new UsageFailure('--limit must be an integer from 1 through 100.');
    if (page === undefined)
      throw new UsageFailure('--limit requires --page only-left|only-right|changed|unchanged|skipped|unavailable.');
  }
  const cursor = values.get('--cursor');
  if (cursor !== undefined && page === undefined && values.get('--record') === undefined)
    throw new UsageFailure('--cursor requires --page or --record.');
  if (record !== undefined) {
    try {
      validComparisonRecordKey(record);
    } catch {
      throw new UsageFailure('--record must be an exact native source record key.');
    }
  }
  const state = values.get('--state');
  const api = values.get('--api');
  if (
    (state !== undefined || api !== undefined) &&
    (!state || !api || !record || !OPEN_LIBRARY_EDITION_KEY.test(record))
  )
    throw new UsageFailure('Edition review requires --state, --api and an exact Open Library Edition --record.');
  if (state !== undefined && (!state.trim() || state === '-'))
    throw new UsageFailure('--state must be an existing importer SQLite file.');
  return {
    json,
    ...(left ? { left } : {}),
    ...(right ? { right } : {}),
    ...(comparisonDir ? { comparisonDir } : {}),
    ...(outputDir ? { outputDir } : {}),
    ...(page ? { page: page as ComparisonKind } : {}),
    ...(limit === undefined ? {} : { limit }),
    ...(cursor ? { cursor } : {}),
    ...(record ? { record } : {}),
    ...(state && api && record ? { editionReview: { state, api, record } } : {}),
  };
}

function jsonSafe(value: unknown): string {
  return JSON.stringify(value).replace(
    /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/gu,
    (character) => `\\u${character.codePointAt(0)!.toString(16).padStart(4, '0')}`,
  );
}

function terminalString(value: string): string {
  return JSON.stringify(value).replace(
    /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/gu,
    (character) => `\\u${character.codePointAt(0)!.toString(16).padStart(4, '0')}`,
  );
}

function terminalSafeMessage(value: string): string {
  return value.replace(
    /[\u007f-\u009f\u2028-\u202e\u2066-\u2069]/gu,
    (character) => `\\u${character.codePointAt(0)!.toString(16).padStart(4, '0')}`,
  );
}

function importInvocation(plan: ComparisonPlan): string[] {
  const alias = plan.source === plan.sourceKind ? '' : ` --source-alias ${terminalString(plan.source)}`;
  return [
    'Ordinary import reopens the actual dump, acquires its lease, and rechecks authority and fences. Comparison evidence does not license a later file, apply a preview, or bypass those checks.',
    `  bun services/importer/src/cli.ts --source ${plan.sourceKind}${alias} --dump <complete-input-path> --state <sqlite-path> --api <https-origin> --account-key <path> --account <uuid> --client <client-id> --auth <https-origin>`,
  ];
}

function baselineLine(view: string, baseline: string | null, present: number): string {
  return view === 'first-import'
    ? 'first-import preview; this is not proof that the server has no existing subjects'
    : `baseline-comparison against captured generation ${terminalString(baseline ?? '')} (present=${present})`;
}

function renderPlan(plan: ComparisonPlan, directory: string): string[] {
  const lines = [
    `Comparison: ${plan.comparisonId}`,
    `Source kind: ${plan.sourceKind}`,
    `Configured source: ${terminalString(plan.source)}`,
    `Left converter: ${terminalString(plan.leftConverter)}`,
    `Right converter: ${terminalString(plan.rightConverter)}`,
    `Converter revisions differ: ${plan.converterDiffers ? 'yes' : 'no'}`,
    `Admitted input paths differ: ${plan.inputDiffers ? 'yes' : 'no'}`,
    `Left input: complete admitted=${plan.leftAdmitted} skipped=${plan.leftSkipped} dump=${terminalString(plan.leftDump)}`,
    `Right input: complete admitted=${plan.rightAdmitted} skipped=${plan.rightSkipped} dump=${terminalString(plan.rightDump)}`,
    `Left view: ${baselineLine(plan.leftView, plan.leftBaseline, plan.leftBaselinePresent)}`,
    `Right view: ${baselineLine(plan.rightView, plan.rightBaseline, plan.rightBaselinePresent)}`,
    `Plan-owned vanished counts: left=${plan.leftVanished} right=${plan.rightVanished}; absence from one dump is an input comparison difference, not that plan's withdrawal eligibility.`,
    `Counts: only-left=${plan.onlyLeftCount} only-right=${plan.onlyRightCount} changed=${plan.changedCount} unchanged=${plan.unchangedCount} skipped=${plan.skippedCount} unavailable=${plan.unavailableCount}`,
    `Comparison store: ${directory}`,
    `Complete: ${plan.complete ? 'yes' : 'no'}`,
  ];
  if (plan.leftBaseline === null && plan.rightBaseline === null)
    lines.push('Neither plan captured a baseline; this first-import comparison does not establish server emptiness.');
  if (plan.inputDiffers && plan.converterDiffers)
    lines.push(
      'Different admitted input and different converter revisions are both present; the captures do not assign causal responsibility.',
    );
  lines.push(...importInvocation(plan));
  return lines;
}

function renderRecord(
  detail: ReturnType<PlanComparison['record']>,
  parts: ReturnType<PlanComparison['parts']>,
): string[] {
  if (!detail.found) return [`Exact record ${terminalString(detail.recordKey)}: not present in this comparison.`];
  const lines = [
    `Exact record ${terminalString(detail.recordKey)}: ${detail.kind}`,
    `  Left: ${detail.leftKind ? `${detail.leftKind} revision=${terminalString(detail.leftRevision ?? '')} digest=${detail.leftDigest} converter=${terminalString(detail.leftConverter ?? '')}${detail.leftSkipped ? ' skipped' : ''}` : 'absent from the left prospective dump'}`,
    `  Right: ${detail.rightKind ? `${detail.rightKind} revision=${terminalString(detail.rightRevision ?? '')} digest=${detail.rightDigest} converter=${terminalString(detail.rightConverter ?? '')}${detail.rightSkipped ? ' skipped' : ''}` : 'absent from the right prospective dump'}`,
    `  Digest distinction: ${detail.digestDiffers ? 'changed' : 'equal'}`,
    `  Converter distinction: ${detail.converterDiffers ? 'changed' : 'equal'}`,
    `  Retained rendered fields: ${detail.retainedEqual ? 'equal; a digest or revision distinction is not complete semantic equivalence' : 'changed'}`,
  ];
  if (detail.kind === 'only-left' || detail.kind === 'only-right') {
    lines.push(
      "  Presence in a preview is prospective source membership. Absence from the other dump is an input comparison difference; source withdrawal eligibility still belongs to that plan's complete acquisition.",
    );
  }
  if (detail.leftVanished || detail.rightVanished) {
    lines.push(
      `  Plan-owned vanished markers: left=${detail.leftVanished ? 'yes' : 'no'} right=${detail.rightVanished ? 'yes' : 'no'}`,
    );
  }
  lines.push(`  Difference parts (${parts.rows.length} of at most ${parts.limit}):`);
  for (const part of parts.rows) {
    lines.push(
      `    ${terminalString(part.address)} ${part.change} domain=${part.domain} before=${part.beforeJson ?? 'none'} after=${part.afterJson ?? 'none'}`,
    );
  }
  lines.push(
    parts.end === 'more'
      ? `  More difference parts are available. Next cursor: ${parts.nextCursor}`
      : "  End of this record's difference parts; no next cursor.",
  );
  return lines;
}

function renderPage(page: ReturnType<PlanComparison['page']>): string[] {
  const lines = [`${page.kind} page (${page.rows.length} of at most ${page.limit} rows):`];
  for (const row of page.rows) {
    lines.push(
      `  ${terminalString(row.recordKey)} ${row.kind} digest=${row.digestDiffers ? 'changed' : 'equal'} converter=${row.converterDiffers ? 'changed' : 'equal'} retained=${row.retainedEqual ? 'equal' : 'changed'}`,
    );
  }
  lines.push(
    page.end === 'more'
      ? `More rows are available. Next cursor: ${page.nextCursor}`
      : 'End of this comparison page; no next cursor.',
  );
  return lines;
}

function renderEditionReview(review: Awaited<ReturnType<typeof reviewEditionPageCount>>): string[] {
  const lines = ['Edition page-count review'];
  for (const [label, observation] of [
    ['Previous provider observation', review.previous],
    ['Incoming provider observation', review.incoming],
  ] as const) {
    lines.push(
      observation
        ? `  ${label}: ${observation.pages ?? 'no admitted page count'} (source=${terminalString(observation.source)} record=${terminalString(observation.record)} revision=${terminalString(observation.revision)} digest=${terminalString(observation.digest)} converter=${terminalString(observation.converter)})`
        : `  ${label}: unavailable in this capture`,
    );
  }
  const current = review.current;
  if (current.status === 'observed') {
    const value =
      current.kind === 'quantity'
        ? [
            current.pages,
            current.lowerBound && `lower bound ${current.lowerBound}`,
            current.upperBound && `upper bound ${current.upperBound}`,
          ]
            .filter(Boolean)
            .join(', ')
        : current.kind === 'somevalue'
          ? 'page count unknown'
          : 'no page count';
    lines.push(
      `  Public Global selection: ${value} (origin=${current.origin}, Edition=${terminalString(current.subject)}, statement=${terminalString(current.statement)}, subject revision=${current.revision})`,
    );
  } else lines.push(`  Public Global selection: ${current.status}`);
  if (review.differs === true) lines.push('  Incoming page count differs from the public Global selection.');
  if (review.differs === false) lines.push('  Incoming page count agrees with the public Global selection.');
  lines.push('  Refresh submits proposals. Changing the Global selection requires separate editorial adoption.');
  return lines;
}

function defaultKind(plan: ComparisonPlan): ComparisonKind | null {
  if (plan.changedCount > 0) return 'changed';
  if (plan.onlyLeftCount > 0) return 'only-left';
  if (plan.onlyRightCount > 0) return 'only-right';
  if (plan.skippedCount > 0) return 'skipped';
  if (plan.unavailableCount > 0) return 'unavailable';
  if (plan.unchangedCount > 0) return 'unchanged';
  return null;
}

function renderEditionCandidates(review: Awaited<ReturnType<typeof compareEditionCandidates>>): string {
  const listed = (items: readonly string[]) => items.map(terminalString).join(', ') || 'unavailable';
  const lines = [
    `Edition candidates in preview ${terminalString(review.previewId)} from ${terminalString(review.source)}`,
    review.sameTitle ? 'The captured titles match.' : 'The captured titles differ.',
  ];
  for (const candidate of review.candidates) {
    lines.push(
      `  ${terminalString(candidate.recordKey)}  ${terminalString(candidate.title)}`,
      `    ISBN-10: ${listed(candidate.isbn10)}`,
      `    ISBN-13: ${listed(candidate.isbn13)}`,
      `    Author identifiers: ${listed(candidate.authors)}`,
      `    Publication year: ${candidate.publicationYear ?? 'unavailable'}`,
      `    Provider publication date: ${candidate.publicationDate === null ? 'unavailable' : terminalString(candidate.publicationDate)}`,
      `    Type: ${candidate.edition.type}  Pages: ${candidate.edition.pages ?? 'unavailable'}`,
      `    Work identifiers: ${listed(candidate.edition.works)}`,
      `    Publisher labels: ${listed(candidate.edition.publishers)}`,
      `    Language identifiers: ${listed(candidate.edition.languages)}`,
      `    Provider revision: ${candidate.recordRevision}  Converter: ${terminalString(candidate.converterRevision)}  Digest: ${candidate.digest}`,
    );
  }
  lines.push('Each candidate retains its own exact Edition record key for review.');
  return `${lines.join('\n')}\n`;
}

function documentFor(comparison: PlanComparison, parsed: ParsedCompareArgs): Record<string, unknown> {
  const plan = comparison.plan;
  const document: Record<string, unknown> = {
    version: 1,
    comparisonId: plan.comparisonId,
    captureDigest: plan.captureDigest,
    source: plan.source,
    sourceKind: plan.sourceKind,
    left: {
      previewId: plan.leftPreviewId,
      converterRevision: plan.leftConverter,
      dumpPath: plan.leftDump,
      view: plan.leftView,
      baseline: plan.leftBaseline ? { generation: plan.leftBaseline, presentCount: plan.leftBaselinePresent } : null,
      admitted: plan.leftAdmitted,
      skipped: plan.leftSkipped,
      vanished: plan.leftVanished,
    },
    right: {
      previewId: plan.rightPreviewId,
      converterRevision: plan.rightConverter,
      dumpPath: plan.rightDump,
      view: plan.rightView,
      baseline: plan.rightBaseline ? { generation: plan.rightBaseline, presentCount: plan.rightBaselinePresent } : null,
      admitted: plan.rightAdmitted,
      skipped: plan.rightSkipped,
      vanished: plan.rightVanished,
    },
    inputDiffers: plan.inputDiffers,
    converterDiffers: plan.converterDiffers,
    complete: plan.complete,
    error: plan.errorIdentity ? { identity: plan.errorIdentity, message: plan.errorMessage } : null,
    counts: {
      onlyLeft: plan.onlyLeftCount,
      onlyRight: plan.onlyRightCount,
      changed: plan.changedCount,
      unchanged: plan.unchangedCount,
      skipped: plan.skippedCount,
      unavailable: plan.unavailableCount,
    },
    store: comparison.directory,
    importInvocation: importInvocation(plan),
  };
  if (parsed.record) {
    const detail = comparison.record(parsed.record);
    document.record = detail;
    if (detail.found)
      document.parts = comparison.parts(parsed.record, {
        limit: parsed.page ? DEFAULT_COMPARISON_PAGE : (parsed.limit ?? DEFAULT_COMPARISON_PAGE),
        ...(parsed.page || !parsed.cursor ? {} : { cursor: parsed.cursor }),
      });
  }
  if (parsed.page)
    document.page = comparison.page(parsed.page, {
      ...(parsed.limit === undefined ? {} : { limit: parsed.limit }),
      ...(parsed.cursor === undefined ? {} : { cursor: parsed.cursor }),
    });
  return document;
}

function errorMessage(error: unknown): { code: number; message: string } {
  if (error instanceof PlanComparisonFailure || error instanceof ComparisonStoreFailure)
    return { code: error.code, message: error.message };
  if (error instanceof DumpInputError) return { code: 2, message: 'Input is unavailable or invalid.' };
  if (error instanceof SourceDestinationError) return { code: error.exitCode, message: error.message };
  if (error instanceof DOMException && error.name === 'AbortError')
    return { code: 130, message: 'Comparison was cancelled.' };
  return { code: 1, message: 'Comparison failed safely; importer state was not changed.' };
}

function requestedJson(argv: readonly string[]): boolean {
  return Array.isArray(argv) && argv.includes('--json');
}

function renderPersonReview(review: Awaited<ReturnType<typeof reviewCrossProviderNames>>): string {
  if (review.status === 'unavailable') return `Person name comparison unavailable. ${review.reason}\n`;
  const lines = [
    `Person ${terminalString(review.subject)}, release ${terminalString(review.release)}, revision ${review.revision}`,
    'Provider observations for schema:name:',
  ];
  for (const { capture, names } of review.providers) {
    lines.push(
      `  ${terminalString(capture.source)} generation=${capture.generation} record=${terminalString(capture.record)} revision=${terminalString(capture.revision)} digest=${terminalString(capture.digest)} converter=${terminalString(capture.converter)}`,
    );
    for (const { language, text, candidate, citations } of names)
      lines.push(
        `    ${terminalString(language)} ${terminalString(text)} candidate=${terminalString(candidate)} citations=${jsonSafe(citations)}`,
      );
  }
  lines.push('Different spellings in shared language slots:');
  const disagreements = review.fields.filter(({ differs }) => differs);
  lines.push(
    disagreements.length
      ? `  ${disagreements.map(({ language }) => terminalString(language)).join(', ')}`
      : '  None observed.',
  );
  lines.push('Current Global selection:');
  for (const { origin, rank, statement, value } of review.current) {
    const displayed =
      value.kind === 'value' ? `${terminalString(value.language)} ${terminalString(value.text)}` : value.kind;
    lines.push(`  ${origin} ${rank} ${displayed} statement=${terminalString(statement)}`);
  }
  if (review.current.length === 0) lines.push('  No current name selection observed.');
  return `${lines.join('\n')}\n`;
}

/** Retained comparison and bounded public review reads. */
export async function runCompareCli(
  argv: readonly string[],
  options: CompareCliOptions = {},
): Promise<CompareCliResult> {
  const jsonRequested = requestedJson(argv);
  let parsed: ParsedCompareArgs | 'help';
  try {
    parsed = parseCompareArgs(argv);
    if (parsed === 'help') return { code: 0, stdout: `${USAGE}\n`, stderr: '', openHandles: 0 };
  } catch (error) {
    const detail = errorMessage(error);
    if (jsonRequested)
      return {
        code: detail.code,
        stdout: `${jsonSafe({ version: 1, error: detail.message })}\n`,
        stderr: '',
        openHandles: 0,
      };
    return {
      code: detail.code,
      stdout: '',
      stderr: `${terminalSafeMessage(detail.message)}\n${USAGE}\n`,
      openHandles: 0,
    };
  }

  let comparison: PlanComparison | undefined;
  try {
    if (parsed.personReview) {
      options.signal?.throwIfAborted();
      const api = normalizeApiOrigin(parsed.personReview.api, options.testOrigin);
      const review = await reviewCrossProviderNames({ ...parsed.personReview, api }, options);
      return {
        code: review.status === 'observed' ? 0 : 2,
        stdout: parsed.json ? `${jsonSafe({ version: 1, personReview: review })}\n` : renderPersonReview(review),
        stderr: '',
        openHandles: 0,
      };
    }
    if (options.signal?.aborted) throw new PlanComparisonFailure('Comparison was cancelled.', 130);
    if (parsed.editionPair) {
      const review = await compareEditionCandidates({
        ...parsed.editionPair,
        ...(options.signal ? { signal: options.signal } : {}),
      });
      return {
        code: 0,
        stdout: parsed.json
          ? `${jsonSafe({ version: 1, editionComparison: review })}\n`
          : renderEditionCandidates(review),
        stderr: '',
        openHandles: 0,
      };
    }
    const api = parsed.editionReview ? normalizeApiOrigin(parsed.editionReview.api, options.testOrigin) : undefined;
    comparison = parsed.comparisonDir
      ? await PlanComparison.open(parsed.comparisonDir)
      : await PlanComparison.build({
          leftDir: parsed.left!,
          rightDir: parsed.right!,
          ...(parsed.outputDir ? { outputDir: parsed.outputDir } : {}),
          ...(options.signal ? { signal: options.signal } : {}),
        });
    const code = comparison.plan.complete ? 0 : 2;
    if (parsed.editionReview && comparison.plan.sourceKind !== 'openlibrary')
      throw new UsageFailure('Edition page-count review requires an Open Library comparison.');
    const editionReview =
      parsed.editionReview && api && comparison.plan.complete
        ? await reviewEditionPageCount(comparison, {
            ...parsed.editionReview,
            api,
            ...(options.fetch ? { fetch: options.fetch } : {}),
            ...(options.signal ? { signal: options.signal } : {}),
          })
        : undefined;
    if (parsed.json)
      return {
        code,
        stdout: `${jsonSafe({
          ...documentFor(comparison, parsed),
          ...(editionReview ? { editionReview } : {}),
        })}\n`,
        stderr: '',
        openHandles: 0,
      };
    const lines = renderPlan(comparison.plan, comparison.directory);
    if (parsed.page) {
      lines.push(
        ...renderPage(
          comparison.page(parsed.page, {
            ...(parsed.limit === undefined ? {} : { limit: parsed.limit }),
            ...(parsed.cursor === undefined ? {} : { cursor: parsed.cursor }),
          }),
        ),
      );
    } else if (!parsed.record) {
      const kind = defaultKind(comparison.plan);
      if (kind) lines.push(...renderPage(comparison.page(kind, { limit: DEFAULT_COMPARISON_PAGE })));
    }
    if (parsed.record) {
      const parts = comparison.parts(parsed.record, {
        limit: parsed.limit ?? DEFAULT_COMPARISON_PAGE,
        ...(parsed.page || !parsed.cursor ? {} : { cursor: parsed.cursor }),
      });
      lines.push(...renderRecord(comparison.record(parsed.record), parts));
    }
    if (editionReview) lines.push(...renderEditionReview(editionReview));
    return { code, stdout: `${lines.join('\n')}\n`, stderr: '', openHandles: 0 };
  } catch (error) {
    const detail = errorMessage(error);
    if (parsed.json)
      return {
        code: detail.code,
        stdout: `${jsonSafe({ version: 1, error: detail.message })}\n`,
        stderr: '',
        openHandles: 0,
      };
    return { code: detail.code, stdout: '', stderr: `${terminalSafeMessage(detail.message)}\n`, openHandles: 0 };
  } finally {
    await comparison?.close();
  }
}

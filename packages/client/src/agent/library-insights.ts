import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { invalid, requireOperations, unexpected } from './library-requests.ts';
import { closed, result, tool, type AgentContext } from './runtime.ts';

const sources = {
  overview: 'library_reading_insights.overview',
  profiles: 'library_reading_insights.profiles',
  assessments: 'library_reading_insights.assessments',
};
const operations = Object.values(sources);
const count = t.String({ pattern: '^[0-9]{1,19}$' });
const pin = t.Object(
  {
    provenance: t.Literal('profile'),
    profileId: t.String({ minLength: 1, maxLength: 1024 }),
    acceptingType: t.String({ minLength: 1, maxLength: 1024 }),
    releaseDigest: t.String({ pattern: '^sha256:[0-9a-f]{64}$' }),
  },
  closed,
);
const meaning = t.Integer({ minimum: 1, maximum: 16 });
const yearSchema = t.Integer({ minimum: 1, maximum: 9999 });
const coverageCount = t.Union([count, t.Null()]);
const unavailable = {
  state: t.Literal('unavailable'),
  reason: t.Enum(['not_installed', 'initializing', 'maintenance_unavailable'] as const),
  coverage: t.Object({ initializedSessions: coverageCount, retainedSessions: coverageCount }, closed),
};
const unavailableProfiles = t.Object(
  { ...unavailable, scope: t.Literal('selected_reported_year'), year: yearSchema },
  closed,
);
const unavailableAssessments = t.Object({ ...unavailable, scope: t.Literal('retained_nonretired_sessions') }, closed);
const unavailableProgress = t.Object(unavailable, closed);
const failed = t.Object(
  {
    status: t.Literal('failed'),
    reason: t.Enum([
      'semantic_not_ready',
      'dependency_unavailable',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
      'deadline_exceeded',
    ] as const),
  },
  closed,
);
type Overview = NonNullable<Awaited<ReturnType<KernelClient['libraryReadingInsights']['get']>>['data']>;
type Panel<K extends keyof Overview['panels']> = Extract<Overview['panels'][K], { status: 'received' }>['value'];

function quantity(value: string) {
  if (!Value.Check(count, value)) unexpected();
  return BigInt(value);
}

function checkSnapshot(
  current: { state: string; source: string; revision: string; retainedSourceRevision: string },
  source: string,
) {
  if (current.state !== 'snapshot' || current.source !== source || !current.revision || !current.retainedSourceRevision)
    unexpected();
}

function checkProfiles(value: Panel<'profiles'>, year: number) {
  if (value.scope !== 'selected_reported_year' || value.year !== year) unexpected();
  if (value.state === 'unavailable') {
    if (!Value.Check(unavailableProfiles, value)) unexpected();
    return value;
  }
  if (
    value.state !== 'available' ||
    value.grouping !== 'exact_retained_profile_pin' ||
    value.dateSource !== 'explicitly_reported_journal_finish' ||
    value.coverage.nativeSessions !== 'complete' ||
    value.coverage.otherHistory !== 'unavailable' ||
    value.historicalLabels !== 'unavailable' ||
    value.limit !== 8 ||
    value.profiles.length > value.limit
  )
    unexpected();
  checkSnapshot(value.currentness, 'reading_insights_v1');
  const pins = new Set<string>();
  for (const { profile } of value.profiles) {
    if (!Value.Check(pin, profile)) unexpected();
    pins.add(JSON.stringify([profile.profileId, profile.acceptingType, profile.releaseDigest]));
  }
  if (pins.size !== value.profiles.length || !Value.Check(count, value.remainder.profileGroups)) unexpected();
  // The displayed set omits the remaining retained groups and unknown historical pins.
  for (const field of ['completedOccurrences', 'repeatOccurrencesWithinProfile'] as const) {
    const visible = value.profiles.reduce((sum, row) => sum + quantity(row[field]), 0n);
    if (visible + quantity(value.remainder[field]) + quantity(value.unknown[field]) !== quantity(value.totals[field]))
      unexpected();
  }
  return value;
}

function checkAssessments(value: Panel<'assessments'>) {
  if (value.scope !== 'retained_nonretired_sessions') unexpected();
  if (value.state === 'unavailable') {
    if (!Value.Check(unavailableAssessments, value)) unexpected();
    return value;
  }
  if (value.state !== 'available' || value.revisions.length > 16) unexpected();
  checkSnapshot(value.currentness, 'reading_insights_assessments_v1');
  const revisions = new Set<number>();
  let included = 0n;
  for (const { meaningRevision, counts, values } of value.revisions) {
    if (!Value.Check(meaning, meaningRevision) || revisions.has(meaningRevision) || values.length > 21) unexpected();
    revisions.add(meaningRevision);
    const scores = new Set<number>();
    let answered = 0n;
    for (const { units, occurrences } of values) {
      if (!Number.isInteger(units) || units < 0 || units > 20 || scores.has(units)) unexpected();
      scores.add(units);
      answered += quantity(occurrences);
    }
    if (answered !== quantity(counts.value)) unexpected();
    included += answered + quantity(counts.absent) + quantity(counts.explicitNull) + quantity(counts.historicalUnknown);
  }
  if (included !== quantity(value.coverage.includedSessions)) unexpected();
  return value;
}

function checkProgress(value: Panel<'currentProgress'>) {
  if (value.state === 'unavailable') {
    if (!Value.Check(unavailableProgress, value)) unexpected();
    return;
  }
  if (value.state !== 'available' || value.scope !== 'active_and_backlog_sessions' || value.limit !== 8) unexpected();
  checkSnapshot(value.currentness, 'reading_insights_current_progress_v1');
  for (const section of [value.active, value.backlog]) {
    if (section.groups.length > value.limit || !Value.Check(count, section.remainder.groupCount)) unexpected();
    // A measured zero and a session without a measurement have different denominators.
    for (const row of [...section.groups, section.remainder]) {
      const occurrences = quantity(row.occurrences);
      if (
        quantity(row.currentValueCount) + quantity(row.missingCurrentValueCount) !== occurrences ||
        quantity(row.totalValueCount) + quantity(row.missingTotalValueCount) !== occurrences
      )
        unexpected();
    }
    for (const group of section.groups)
      if (!Value.Check(pin, group.meaning.profilePin) || !Value.Check(meaning, group.meaning.meaningRevision))
        unexpected();
  }
}

function months(rows: readonly { month: number }[]) {
  return (
    rows.length === 12 &&
    new Set(rows.map(({ month }) => month)).size === 12 &&
    rows.every(({ month }) => Number.isInteger(month) && month >= 1 && month <= 12)
  );
}

function checkCompletions(value: Panel<'allTime'>) {
  if (
    value.scope !== 'retained_native_sessions' ||
    value.coverage.nativeSessions !== 'complete' ||
    value.coverage.otherHistory !== 'unavailable' ||
    value.currentness.state !== 'snapshot' ||
    !value.currentness.revision
  )
    unexpected();
}

// The all-media goal and the overview use the same independent reported-year snapshot.
export function checkReportedYear(value: Panel<'reportedYear'>, year: number) {
  checkCompletions(value);
  if (
    value.year !== year ||
    value.calendar !== 'gregorian' ||
    value.dateSource !== 'explicitly_reported_journal_finish' ||
    !months(value.months)
  )
    unexpected();
  const allocated = value.months.reduce((total, row) => total + quantity(row.completedOccurrences), 0n);
  if (allocated + quantity(value.monthUnallocated.completedOccurrences) !== quantity(value.completedOccurrences))
    unexpected();
}

// The overview is a composition of independent snapshots. A failed panel can coexist with useful results.
function overview(value: Overview, year: number, diary: boolean) {
  if (value.scope !== 'private_reading_insights' || value.year !== year) unexpected();
  const { panels, actions } = value;
  const { allTime, reportedYear, profiles, assessments, currentProgress } = panels;
  for (const panel of [allTime, reportedYear, profiles, assessments, currentProgress])
    if (panel.status !== 'received' && !Value.Check(failed, panel)) unexpected();
  if (allTime.status === 'received') checkCompletions(allTime.value);
  if (reportedYear.status === 'received') checkReportedYear(reportedYear.value, year);
  if (profiles.status === 'received') checkProfiles(profiles.value, year);
  if (assessments.status === 'received') checkAssessments(assessments.value);
  if (currentProgress.status === 'received') checkProgress(currentProgress.value);
  // Preserve only the existing, exact diary destinations. A panel never opens a diary visit.
  const operationId = 'library_diary.list';
  if (
    !Value.Equal(actions.diary, { operationId, query: { year } }) ||
    !Value.Equal(actions.unallocatedMonth, { operationId, query: { year, month: 'unallocated' } }) ||
    !months(actions.months) ||
    actions.months.some(
      (entry) => !Value.Equal(entry, { operationId, month: entry.month, query: { year, month: entry.month } }),
    )
  )
    unexpected();
  return { scope: value.scope, year, panels, ...(diary && { actions }) };
}

export function insightsTool(context: AgentContext) {
  return tool(
    'library_reading_insights',
    'Review private reading across media. Use overview with a reported finish year for panel coverage, active and abandoned progress and diary destinations. Use profiles with a year for historical groups and remainder. Use assessments without year for retained sessions by score meaning. Snapshots are independent. Keep unavailable and failed panels distinct from zero.',
    t.Object(
      {
        focus: t.Enum(['overview', 'profiles', 'assessments'] as const),
        year: t.Optional(yearSchema),
      },
      closed,
    ),
    async ({ focus, year }) => {
      requireOperations(context, sources[focus]);
      const client = context.kernel();
      if (focus === 'assessments') {
        if (year !== undefined) invalid('Assessments cover all retained sessions. Omit year.');
        return checkAssessments(result(await client.libraryReadingInsightsAssessments.get({ query: {} })));
      }
      if (!year) invalid('Choose the reported finish year.');
      if (focus === 'profiles')
        return checkProfiles(result(await client.libraryReadingInsightsProfiles.get({ query: { year } })), year);
      return overview(
        result(await client.libraryReadingInsights.get({ query: { year } })),
        year,
        context.toolsFor('library_diary.list').includes('library_diary'),
      );
    },
    { access: 'private', operations, anyOf: operations },
  );
}

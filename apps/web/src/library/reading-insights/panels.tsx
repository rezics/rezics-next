import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { ResourceDetails } from '../../resource-details';
import { ReportedMonths, monthLink } from '../reported-months';
import { LibraryDisclosureSummary } from '../disclosure-summary';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import type { PanelValue, ReadingInsightsOverview } from './native';
import { insightsDiaryHref } from './address';
import { buttonVariants } from '@rezics/ui/shadcn/button';

export const insightLink = buttonVariants({
  variant: 'link',
  className: 'ui-control px-0',
});
const cell = 'border-b border-border py-3 pe-2 text-start align-top tabular-nums [overflow-wrap:anywhere]';
export function Facts({ values }: { values: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid min-w-0 grid-cols-2 items-end gap-x-5 gap-y-3">
      {values.map(([name, value]) => (
        <div key={name} className="min-w-0">
          <dt className="text-sm text-muted-foreground">{name}</dt>
          <dd className="h-auto break-words font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
function exact(value: string | number | null) {
  return value === null ? m.library_insights_not_supplied() : String(value);
}
function Coverage({ value }: { value: { initializedSessions: string | null; retainedSessions: string | null } }) {
  return (
    <p className="text-sm text-muted-foreground">
      {m.library_insights_coverage({
        initialized: value.initializedSessions ?? m.library_insights_unknown(),
        retained: value.retainedSessions ?? m.library_insights_unknown(),
      })}
    </p>
  );
}
function Snapshot({ value }: { value: { revision: string; source?: string; retainedSourceRevision?: string } }) {
  return (
    <ResourceDetails label={m.library_insights_exact_details()} className="text-sm">
      <Facts
        values={[
          [m.library_insights_snapshot(), value.revision],
          ...(value.source === undefined ? [] : [[m.library_insights_source(), value.source] as const]),
          ...(value.retainedSourceRevision === undefined
            ? []
            : [[m.library_insights_retained_revision(), value.retainedSourceRevision] as const]),
        ]}
      />
    </ResourceDetails>
  );
}
function Unavailable({
  value,
}: {
  value: {
    reason: 'not_installed' | 'initializing' | 'maintenance_unavailable';
    coverage: { initializedSessions: string | null; retainedSessions: string | null };
  };
}) {
  const message =
    value.reason === 'not_installed'
      ? m.library_insights_not_installed()
      : value.reason === 'initializing'
        ? m.library_insights_initializing()
        : m.library_insights_maintenance_unavailable();
  return (
    <div role="status" className="space-y-3">
      <p>{message}</p>
      <Coverage value={value.coverage} />
    </div>
  );
}
export function InsightsPanel<T>({
  id,
  title,
  value,
  children,
  failedContent,
}: {
  id: string;
  title: string;
  value: { status: 'received'; value: T } | { status: 'failed'; reason: string };
  children: (value: T) => ReactNode;
  failedContent?: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-3 py-5 first:pt-0">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {value.status === 'failed' ? (
        <>
          <div role="status">
            <p>{m.library_insights_failed()}</p>
            <ResourceDetails label={m.library_insights_exact_details()} className="text-sm">
              <code>{value.reason}</code>
            </ResourceDetails>
          </div>
          {failedContent}
        </>
      ) : (
        children(value.value)
      )}
    </section>
  );
}
type CompletionCounts = Pick<
  PanelValue<'allTime'>,
  'completedOccurrences' | 'distinctCompletedSubjects' | 'repeatOccurrences' | 'completedOccurrencesWithUnknownProfile'
>;
function completionFacts(value: CompletionCounts) {
  return [
    [m.library_insights_completed(), value.completedOccurrences],
    [m.library_insights_distinct(), value.distinctCompletedSubjects],
    [m.library_insights_repeats(), value.repeatOccurrences],
    [m.library_insights_unknown_profile(), value.completedOccurrencesWithUnknownProfile],
  ] as const;
}
export function AllTimePanel({ value }: { value: PanelValue<'allTime'> }) {
  return (
    <>
      <div className="[&_dd]:text-xl @min-[36rem]/insights:[&_dl]:grid-cols-4">
        <Facts values={completionFacts(value)} />
      </div>
      <p className="text-sm text-muted-foreground">{m.library_insights_native_only()}</p>
      <Snapshot value={value.currentness} />
    </>
  );
}
export function YearPanel({
  value,
  actions,
  current,
}: {
  value: PanelValue<'reportedYear'>;
  actions: ReadingInsightsOverview['actions'];
  current: () => boolean;
}) {
  const locale = getLocale();
  return (
    <>
      <p className="max-w-prose text-sm text-muted-foreground">{m.library_insights_year_help()}</p>
      <div className="py-1 [&_dd]:text-2xl [&_dd]:tracking-tight [&_dl]:items-end @min-[36rem]/insights:[&_dl]:grid-cols-4">
        <Facts values={completionFacts(value)} />
      </div>
      <nav aria-label={m.library_insights_diary()} className="flex flex-wrap gap-x-5">
        <a
          href={insightsDiaryHref(actions.diary, locale)}
          className={insightLink}
          onClick={(event) => {
            if (!current()) event.preventDefault();
          }}
        >
          {m.library_insights_diary()}
        </a>
        <a
          href={`/${locale}/library/goals?year=${value.year}`}
          className={insightLink}
          onClick={(event) => {
            if (!current()) event.preventDefault();
          }}
        >
          {m.library_yearly_goal_title()}
        </a>
      </nav>
      <ReportedMonths
        summary={value}
        unallocated={m.library_insights_unallocated()}
        link={(month, label) => {
          const action =
            month === 'unallocated' ? actions.unallocatedMonth : actions.months.find((item) => item.month === month);
          if (!action) return label;
          return (
            <a
              className={monthLink}
              href={insightsDiaryHref(action, locale)}
              onClick={(event) => {
                if (!current()) event.preventDefault();
              }}
            >
              {label}
            </a>
          );
        }}
      />
      <p className="text-sm text-muted-foreground">{m.library_insights_unallocated_help()}</p>
      <Facts
        values={[
          [m.library_insights_missing_finish(), value.coverage.completedOccurrencesWithMissingFinish],
          [m.library_insights_unsupported_finish(), value.coverage.completedOccurrencesWithUnsupportedFinish],
        ]}
      />
      <details className="text-sm">
        <LibraryDisclosureSummary>{m.rw_progress_about_counts()}</LibraryDisclosureSummary>
        <div className="space-y-2">
          <p>{m.library_insights_native_only()}</p>
          <Coverage value={value.coverage} />
          <p>{m.library_insights_precision()}</p>
          <p>{m.library_diary_year_precision_counts(value.finishPrecision)}</p>
          <Snapshot value={value.currentness} />
        </div>
      </details>
    </>
  );
}
type Profile = Extract<PanelValue<'profiles'>, { state: 'available' }>['profiles'][number]['profile'];
function ProfilePin({ value }: { value: Profile }) {
  return (
    <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
      <IdentifierDetail label={m.library_insights_profile_id()} value={value.profileId} />
      <IdentifierDetail label={m.library_insights_release()} value={value.releaseDigest} />
      <IdentifierDetail label={m.library_insights_accepting_type()} value={value.acceptingType} />
      <div>
        <dt className="text-muted-foreground">{m.library_insights_provenance()}</dt>
        <dd className="mt-1">{value.provenance}</dd>
      </div>
    </dl>
  );
}

// Only the retained pin is evidence. A label from today's release could describe a different profile.
function profileSummary(profile: Profile, visible: Profile[], context: 'profiles' | 'units') {
  const sameName = visible.filter((pin) => pin.profileId === profile.profileId);
  const sameType = sameName.filter((pin) => pin.acceptingType === profile.acceptingType);
  const names = visible.map((pin) => pin.profileId);
  const name =
    context === 'profiles' || sameName.length < visible.length
      ? shortenIdentifier(profile.profileId, names)
      : undefined;
  const types = sameName.map((pin) => pin.acceptingType);
  const showType = sameType.length !== sameName.length;
  const releases = sameType.map((pin) => pin.releaseDigest);
  const showRelease = releases.some((digest) => digest !== profile.releaseDigest);
  return {
    label: [
      name,
      showType && shortenIdentifier(profile.acceptingType, types),
      showRelease && shortenIdentifier(profile.releaseDigest, releases),
    ]
      .filter(Boolean)
      .join(' · '),
    identity: (
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs font-medium">
        {!name ? null : name === profile.profileId ? (
          <bdi>{name}</bdi>
        ) : (
          <ResourceIdentifier value={profile.profileId} peers={names} label={m.library_insights_profile_id()} />
        )}
        {showType ? (
          <ResourceIdentifier value={profile.acceptingType} peers={types} label={m.library_insights_accepting_type()} />
        ) : null}
        {showRelease ? (
          <ResourceIdentifier value={profile.releaseDigest} peers={releases} label={m.library_insights_release()} />
        ) : null}
      </span>
    ),
  };
}

export function ProfilesPanel({ value }: { value: PanelValue<'profiles'> }) {
  if (value.state === 'unavailable') return <Unavailable value={value} />;
  const profiles = value.profiles.map((row) => row.profile);
  const rows = [
    ...value.profiles.map((row) => ({
      key: JSON.stringify(row.profile),
      ...profileSummary(row.profile, profiles, 'profiles'),
      ...row,
    })),
    { key: 'unknown', label: m.library_insights_unknown_profile(), ...value.unknown, profile: null },
    {
      key: 'remainder',
      label: m.library_insights_remaining_profiles({ count: value.remainder.profileGroups }),
      ...value.remainder,
      profile: null,
    },
  ];
  return (
    <>
      <p className="font-medium">{m.library_diary_period_year({ year: value.year })}</p>
      <p className="text-sm text-muted-foreground">{m.library_insights_profile_help()}</p>
      <Facts
        values={[
          [m.library_insights_completed(), value.totals.completedOccurrences],
          [m.library_insights_within_profile(), value.totals.repeatOccurrencesWithinProfile],
        ]}
      />
      <div className="min-w-0">
        <table className="w-full table-fixed text-sm [&_th:first-child]:w-[45%] [&_th]:align-middle [&_td]:align-middle">
          <caption className="sr-only">{m.library_insights_profiles()}</caption>
          <thead>
            <tr>
              {[
                m.library_insights_profile_id(),
                m.library_progress_state_completed(),
                m.library_insights_within_profile(),
              ].map((label) => (
                <th key={label} scope="col" className={cell}>
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          {rows.map((row) => (
            <tbody key={row.key}>
              <tr>
                <th scope="row" className={cell}>
                  <div className="flex items-center justify-between gap-1">
                    {'identity' in row ? row.identity : row.label}
                    {row.profile ? (
                      <ResourceDetails
                        label={m.library_insights_exact_details()}
                        triggerLabel={`${m.library_insights_exact_details()} · ${row.label}`}
                        className="text-sm"
                      >
                        <ProfilePin value={row.profile} />
                      </ResourceDetails>
                    ) : null}
                  </div>
                </th>
                <td className={cell}>{row.completedOccurrences}</td>
                <td className={cell}>{row.repeatOccurrencesWithinProfile}</td>
              </tr>
            </tbody>
          ))}
        </table>
      </div>
      <p className="text-sm text-muted-foreground">{m.library_insights_native_only()}</p>
      <Coverage value={value.coverage} />
      <Snapshot value={value.currentness} />
    </>
  );
}
type Progress = Extract<PanelValue<'currentProgress'>, { state: 'available' }>;
function GroupCounts({ value }: { value: Omit<Progress['active']['remainder'], 'groupCount'> }) {
  return (
    <p className="text-sm text-muted-foreground">
      {m.library_insights_group_counts({
        occurrences: value.occurrences,
        current: value.currentValueCount,
        missingCurrent: value.missingCurrentValueCount,
        total: value.totalValueCount,
        missingTotal: value.missingTotalValueCount,
      })}
    </p>
  );
}
function ProgressScope({
  value,
  state,
  current,
}: {
  value: Progress['active'];
  state: 'active' | 'abandoned';
  current: () => boolean;
}) {
  return (
    <section className="space-y-4">
      <h3 className="text-lg font-medium">
        <a
          className={monthLink}
          href={`/${getLocale()}/library/progress?state=${state}`}
          onClick={(event) => {
            if (!current()) event.preventDefault();
          }}
        >
          {state === 'active' ? m.library_insights_active() : m.library_insights_backlog()}
        </a>
      </h3>
      <p>{m.library_insights_scope_counts({ sessions: value.sessionCount, covered: value.coveredSessions })}</p>
      {value.sessionCount === '0' ? <p>{m.library_insights_none()}</p> : null}
      <ul className="space-y-4">
        {value.groups.map((group) => {
          const meaning = group.meaning;
          const sameUnit = value.groups
            .map((row) => row.meaning)
            .filter((item) => item.unit === meaning.unit && item.mode === meaning.mode);
          const sameMeasure = sameUnit.filter((item) => item.unitId === meaning.unitId);
          const sameRevision = sameMeasure.filter((item) => item.meaningRevision === meaning.meaningRevision);
          const units = sameUnit.map((item) => item.unitId);
          const showUnitId = sameUnit.length !== sameMeasure.length;
          const revision =
            sameMeasure.length !== sameRevision.length
              ? m.library_insights_revision({ revision: meaning.meaningRevision })
              : undefined;
          const profile =
            sameRevision.length > 1
              ? profileSummary(
                  meaning.profilePin,
                  sameRevision.map((item) => item.profilePin),
                  'units',
                )
              : undefined;
          const caption = [
            meaning.unit,
            showUnitId && shortenIdentifier(meaning.unitId, units),
            revision,
            profile?.label,
          ]
            .filter(Boolean)
            .join(' · ');
          const currentLabel =
            meaning.mode === 'cursor_position'
              ? m.library_insights_current_cursor()
              : meaning.mode === 'completed_units'
                ? m.library_insights_current_units()
                : m.library_insights_current_amount();
          return (
            <li
              key={JSON.stringify(meaning)}
              className="min-w-0 space-y-2 border-t pt-3 @max-[24rem]/insights:[&>dl]:grid-cols-1"
            >
              <div className="flex min-w-0 items-center justify-between gap-2">
                <h4 className="flex min-w-0 flex-wrap items-center gap-x-2 font-medium">
                  <bdi>{meaning.unit}</bdi>
                  {showUnitId ? (
                    <ResourceIdentifier label={m.library_insights_unit_id()} value={meaning.unitId} peers={units} />
                  ) : null}
                  {revision ? <span className="text-sm text-muted-foreground">{revision}</span> : null}
                  {profile?.identity}
                </h4>
                <ResourceDetails
                  label={m.library_insights_exact_details() + ' · ' + meaning.unit}
                  triggerLabel={[m.library_insights_exact_details(), currentLabel, caption].join(' · ')}
                  className="text-sm"
                >
                  <div className="space-y-4">
                    <ProfilePin value={meaning.profilePin} />
                    <p>{m.library_insights_revision({ revision: meaning.meaningRevision })}</p>
                    <Facts
                      values={[
                        [
                          m.library_insights_unit_id(),
                          <ResourceIdentifier full label={m.library_insights_unit_id()} value={meaning.unitId} />,
                        ],
                        [m.library_insights_unit(), meaning.unit],
                        [m.library_insights_mode(), meaning.mode],
                        [m.library_insights_dimension(), exact(meaning.dimension)],
                        [m.library_insights_decimal_places(), exact(meaning.precision)],
                        [m.library_insights_minimum(), exact(meaning.minimum)],
                        [m.library_insights_maximum(), exact(meaning.maximum)],
                        [m.library_insights_total_policy(), exact(meaning.totalPolicy)],
                        [m.library_insights_identity(), meaning.identityKind],
                        [m.library_insights_structure(), meaning.structureKind],
                        [m.library_insights_locator(), exact(meaning.locator)],
                      ]}
                    />
                  </div>
                </ResourceDetails>
              </div>
              <Facts
                values={[
                  [currentLabel, exact(group.currentValue)],
                  [m.library_insights_total_value(), exact(group.totalValue)],
                ]}
              />
              {meaning.mode === 'cursor_position' ? (
                <p className="text-sm text-muted-foreground">{m.library_insights_cursor_help()}</p>
              ) : null}
              <GroupCounts value={group} />
            </li>
          );
        })}
      </ul>
      <div className="space-y-2 border-t border-border pt-3">
        <p>{m.library_insights_remaining_groups({ count: value.remainder.groupCount })}</p>
        <GroupCounts value={value.remainder} />
      </div>
    </section>
  );
}
export function ProgressPanel({ value, current }: { value: PanelValue<'currentProgress'>; current: () => boolean }) {
  if (value.state === 'unavailable') return <Unavailable value={value} />;
  return (
    <>
      <p className="text-sm text-muted-foreground">{m.library_insights_current_help()}</p>
      <p>
        {m.library_insights_scope_counts({
          sessions: value.coverage.currentSessions,
          covered: value.coverage.coveredSessions,
        })}
      </p>
      <Facts
        values={[
          [m.library_insights_covered(), value.coverage.coveredSessions],
          [m.library_insights_unsupported(), value.coverage.unsupportedSessions],
        ]}
      />
      <p className="text-sm text-muted-foreground">{m.library_insights_group_help()}</p>
      <div className="grid min-w-0 items-start gap-6 @min-[42rem]/insights:grid-cols-2">
        <ProgressScope state="active" current={current} value={value.active} />
        <ProgressScope state="abandoned" current={current} value={value.backlog} />
      </div>
      <Coverage value={value.coverage} />
      <Snapshot value={value.currentness} />
    </>
  );
}
export function AssessmentsPanel({ value }: { value: PanelValue<'assessments'> }) {
  if (value.state === 'unavailable') return <Unavailable value={value} />;
  return (
    <>
      <p className="text-sm text-muted-foreground">{m.library_insights_assessments_help()}</p>
      <p>
        {m.library_insights_scope_counts({
          sessions: value.coverage.retainedSessions ?? m.library_insights_unknown(),
          covered: value.coverage.includedSessions,
        })}
      </p>
      {value.coverage.includedSessions === '0' ? <p>{m.library_insights_none()}</p> : null}
      <ul className="grid min-w-0 gap-6 @min-[42rem]/insights:grid-cols-2">
        {value.revisions.map((row) => (
          <li key={row.meaningRevision} className="min-w-0 space-y-3 border-t border-border pt-4">
            <h3 className="font-medium">{m.library_insights_revision({ revision: row.meaningRevision })}</h3>
            <Facts
              values={[
                [m.library_insights_absent(), row.counts.absent],
                [m.library_insights_explicit_null(), row.counts.explicitNull],
                [m.library_insights_value(), row.counts.value],
                [m.library_insights_historical_unknown(), row.counts.historicalUnknown],
              ]}
            />
            <div className="min-w-0">
              <table className="w-full table-fixed text-sm">
                <caption className="sr-only">{m.library_insights_revision({ revision: row.meaningRevision })}</caption>
                <thead>
                  <tr>
                    <th scope="col" className={cell}>
                      {m.library_insights_assessment_value()}
                    </th>
                    <th scope="col" className={cell}>
                      {m.library_insights_occurrences()}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {row.values.map((bucket) => (
                    <tr key={bucket.units}>
                      <th scope="row" className={cell}>
                        {bucket.units / 2}
                      </th>
                      <td className={cell}>{bucket.occurrences}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </li>
        ))}
      </ul>
      <Coverage value={value.coverage} />
      <Snapshot value={value.currentness} />
    </>
  );
}

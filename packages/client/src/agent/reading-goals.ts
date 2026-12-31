import {
  validYearlyGoalTarget,
  YEARLY_COMPLETION_GOAL_METRIC,
  YEARLY_GOAL_LIMITS,
  YEARLY_GOAL_METRICS,
  type YearlyGoalMetric,
} from '@rezics/progress';
import { Type as t, type Static } from 'typebox';
import { Value } from 'typebox/value';
import type { KernelClient } from '../index.ts';
import { reviewed } from './library-entry-record.ts';
import { checkReportedYear } from './library-insights.ts';
import { confirmed, invalid, readBack, uncertain, unexpected } from './library-requests.ts';
import { goalProgressTool } from './reading-goal-progress.ts';
import { closed, command, result, tool, type AgentContext } from './runtime.ts';
import { requireReview, reviewSha256 } from './subject-review.ts';

const read = 'library_yearly_goal.read';
const write = 'library_yearly_goal.update';
const save = 'library_yearly_goal_save';
const clear = 'library_yearly_goal_clear';
const selection = { year: t.Integer({ minimum: 1, maximum: 9999 }), metric: t.Enum(YEARLY_GOAL_METRICS) };
const amount = t.Integer({ minimum: 1, maximum: Math.max(...Object.values(YEARLY_GOAL_LIMITS)) });
const nullable = t.Union([amount, t.Null()]);
const action = t.Union([
  t.Object({ allowed: t.Literal(true) }, closed),
  t.Object(
    { allowed: t.Literal(false), reason: t.Enum(['not_authorized', 'target_unavailable', 'no_target'] as const) },
    closed,
  ),
]);
const revision = t.String({ pattern: '^[1-9][0-9]{0,18}$' });
const maxRevision = 9_223_372_036_854_775_807n;
const edit = t.Object(
  { ...selection, previous: nullable, target: amount, expectedRevision: t.Union([revision, t.Null()]) },
  closed,
);
const removal = t.Object({ ...selection, previous: amount, target: t.Null(), expectedRevision: revision }, closed);
type Query = { year: number; metric: YearlyGoalMetric };
type Goal = NonNullable<Awaited<ReturnType<KernelClient['libraryYearlyCompletionGoal']['get']>>['data']>;
type Review = Static<typeof edit> | Static<typeof removal>;

function validRevision(value: string) {
  return Value.Check(revision, value) && BigInt(value) <= maxRevision;
}

function checkGoal(value: Goal, query: Query) {
  const { year, metric, viewer, target, progress } = value;
  if (
    year !== query.year ||
    metric !== query.metric ||
    viewer.state !== 'owner' ||
    viewer.actions.navigateYear.allowed !== true
  )
    unexpected();
  const { editTarget, clearTarget } = viewer.actions;
  if (!Value.Check(action, editTarget) || !Value.Check(action, clearTarget)) unexpected();
  if (target.state === 'unavailable') {
    if (target.reason !== 'not_installed' || editTarget.allowed || clearTarget.allowed) unexpected();
  } else {
    if (target.state === 'set') {
      if (!validYearlyGoalTarget(metric, target.target) || !validRevision(target.revision)) unexpected();
    } else if (
      target.state !== 'none' ||
      clearTarget.allowed ||
      (target.revision !== null && !validRevision(target.revision))
    )
      unexpected();
  }
  if (metric !== YEARLY_COMPLETION_GOAL_METRIC) {
    if (progress.state !== 'reading_report') unexpected();
  } else if (progress.state === 'available') checkReportedYear(progress.summary, year);
  else if (progress.state !== 'unavailable' || progress.reason !== 'summary_unavailable') unexpected();
  return value;
}

function checkAmount(metric: YearlyGoalMetric, value: number | null) {
  if (value !== null && !validYearlyGoalTarget(metric, value))
    invalid('Use a whole target from 1 to ' + YEARLY_GOAL_LIMITS[metric] + ' for this metric.');
}

function preview(context: AgentContext, goal: Goal, proposed: number | null) {
  const { year, metric, viewer, target } = goal;
  const blocked = (reason: string) => ({ state: 'blocked', reason, command: null });
  if (target.state === 'unavailable') return blocked('target_unavailable');
  const previous = target.state === 'set' ? target.target : null;
  if (proposed === previous) return { state: 'unchanged', command: null };
  const permission = proposed === null ? viewer.actions.clearTarget : viewer.actions.editTarget;
  if (!permission.allowed) return blocked(permission.reason);
  if (!context.canUseAction(write, 'progress_session:update')) return blocked('not_authorized');
  if (target.revision !== null && BigInt(target.revision) === maxRevision) return blocked('revision_exhausted');
  const tool = proposed === null ? clear : save;
  return {
    state: 'review',
    tool,
    enabledInHost: context.toolsFor(write).includes(tool),
    command: reviewed(context, write, { year, metric, previous, expectedRevision: target.revision, target: proposed }),
  };
}

export function readingGoalTools(context: AgentContext) {
  const endpoint = () => context.kernel().libraryYearlyCompletionGoal;
  async function goal(query: Query) {
    return checkGoal(result(await endpoint().get({ query })), query);
  }
  async function change({ key, review, reviewSha256: digest }: { key: string; review: Review; reviewSha256: string }) {
    requireReview(context, write, { key, review }, digest);
    const { year, metric, previous, expectedRevision, target } = review;
    checkAmount(metric, target);
    checkAmount(metric, previous);
    if (
      target === previous ||
      (previous !== null && expectedRevision === null) ||
      (expectedRevision !== null && (!validRevision(expectedRevision) || BigInt(expectedRevision) === maxRevision))
    )
      invalid('Review the latest target and its exact revision before making a change.');
    // Let the native conditional command resolve the original key first. A reread cannot settle a lost reply.
    const receipt = result(await endpoint().put({ year, metric, target, expectedRevision }, command(key)));
    if (
      receipt.year !== year ||
      receipt.metric !== metric ||
      receipt.target !== target ||
      !validRevision(receipt.revision) ||
      BigInt(receipt.revision) !== BigInt(expectedRevision ?? '0') + 1n
    )
      uncertain();
    return readBack(
      { year, metric, target, revision: receipt.revision },
      async () => {
        const current = (await goal({ year, metric })).target;
        if (current.state === 'unavailable') unexpected();
        return current;
      },
      (current) =>
        current.revision === receipt.revision && (current.state === 'set' ? current.target : null) === target,
    );
  }

  return [
    tool(
      'library_yearly_goal',
      'Read one Gregorian finish year and metric. Optionally preview proposedTarget without writing. Whole targets are 1 to 1000 completions or books, 1000000 pages or 36000000 playback seconds. Null previews a clear. Preserve a cleared revision. Book metrics need a separate complete progress report.',
      t.Object({ ...selection, proposedTarget: t.Optional(nullable) }, closed),
      async ({ year, metric, proposedTarget }) => {
        if (proposedTarget !== undefined) checkAmount(metric, proposedTarget);
        const current = await goal({ year, metric });
        return {
          ...current,
          maximum: YEARLY_GOAL_LIMITS[metric],
          ...(proposedTarget !== undefined && { preview: preview(context, current, proposedTarget) }),
        };
      },
      { access: 'private', operations: [read] },
    ),
    goalProgressTool(context),
    tool(
      save,
      'After approval, pass the exact private command from library_yearly_goal and confirmed true. The original key and revision settle a lost reply even after a later edit. Check the current target separately.',
      t.Object({ ...confirmed, review: edit, reviewSha256 }, closed),
      change,
      { access: 'draft', operations: [write, read] },
      'replace',
    ),
    tool(
      clear,
      'Confirm the exact clear preview for this metric and year. Keep the old amount and new empty revision for a separately approved restoration. Reading history survives.',
      t.Object({ ...confirmed, review: removal, reviewSha256 }, closed),
      change,
      { access: 'discard', operations: [write, read] },
    ),
  ];
}

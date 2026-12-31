import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import type { LibraryExportPage, LibraryExportStatus } from '../index.ts';
import { parseRetryAfterDeadline } from '../problem.ts';
import { hostedReadingTools } from './hosted-reading.ts';
import { libraryEntryTools } from './library-entry.ts';
import { libraryStatusProposalTools } from './library-status-proposal.ts';
import { copyTools } from './library-copies.ts';
import { feedbackTools } from './library-feedback.ts';
import { historyTools } from './library-history.ts';
import { insightsTool } from './library-insights.ts';
import { labelTools } from './library-labels.ts';
import { progressTools } from './library-progress.ts';
import { readingDayTools } from './library-reading-days.ts';
import { readingGoalTools } from './reading-goals.ts';
import { readingShelfTools } from './reading-shelf.ts';
import { collectionDesignationTools } from './collection-designation.ts';
import { AgentError, closed, command, id, result, tool, type AgentContext } from './runtime.ts';

const cursor = t.String({ minLength: 1, maxLength: 4096 });
const selection = t.Object(
  {
    limit: t.Optional(t.Integer({ minimum: 1, maximum: 20, default: 6 })),
    realmId: t.Optional(id),
    cursor: t.Optional(cursor),
  },
  closed,
);

function continueTool(context: AgentContext) {
  return tool(
    'library_continue',
    'Read one private Continue page with active progress. While preparing, wait retryAfterSeconds and use cursor. Otherwise use next as cursor. Keep the same limit and realmId.',
    selection,
    async ({ limit = 6, ...query }) => {
      const response = await context.kernel().libraryContinue.get({ query: { ...query, limit, view: 'FULL' } });
      const page = result<NonNullable<typeof response.data>>(response);
      if (response.status === 202) {
        const headers = new Headers(response.headers);
        const position = headers.get('x-rezics-continue-cursor');
        const now = Date.now();
        const deadline = parseRetryAfterDeadline(headers.get('retry-after'), now);
        if (
          !('preparing' in page) ||
          page.preparing !== true ||
          !Value.Check(cursor, position) ||
          !deadline ||
          deadline <= now
        )
          throw new AgentError('Incomplete Continue position or delay. Pause before restarting the selection.');
        return { preparing: true, cursor: position, retryAfterSeconds: Math.ceil((deadline - now) / 1000) };
      }
      if (
        response.status !== 200 ||
        !('subjects' in page) ||
        !Array.isArray(page.subjects) ||
        page.subjects.length > limit ||
        (page.next !== null && !Value.Check(cursor, page.next))
      )
        throw new AgentError('Invalid Continue page.');

      const subjects = page.subjects.map(
        ({ subjectId, subject, state, lastActivityAt, activeProgressSession: session }) => {
          if (!Value.Check(id, subjectId) || (subject != null && subject.id !== subjectId))
            throw new AgentError('Unexpected Continue Subject.');
          // A merged Subject can still have an active session under its original ID or a particular edition.
          if (
            session !== null &&
            (session.state !== 'active' ||
              !Value.Check(id, session.id) ||
              !Value.Check(id, session.subjectId) ||
              (session.versionSubjectId !== null && !Value.Check(id, session.versionSubjectId)))
          )
            throw new AgentError('Unexpected Continue session.');
          const label = subject?.label;
          return {
            subjectId,
            label: label ? { value: label.value, language: label.language } : null,
            state,
            lastActivityAt,
            activeProgressSession: session,
          };
        },
      );
      return { subjects, next: page.next };
    },
    { access: 'private', operations: ['library_continue.list'] },
  );
}

const stopped = new Set(['cancelled', 'expired', 'stale', 'limit']);
const invalidExport = () =>
  new AgentError('Invalid Library export response. Check the capture by ID or retry creation with the original key.');

function matchesCapture(value: LibraryExportStatus | NonNullable<LibraryExportPage['manifest']>, exportId: string) {
  return value.exportId === exportId && value.privacy === 'private' && value.fullExport === false;
}

function status(value: LibraryExportStatus, exportId = value.exportId) {
  const { state, first } = value;
  const valid =
    state === 'collecting' || state === 'ready' ? Value.Check(cursor, first) : stopped.has(state) && first === null;
  if (!valid || !Value.Check(id, exportId) || !matchesCapture(value, exportId)) throw invalidExport();
  return value;
}

function exportPage(page: LibraryExportPage, exportId: string, accountId: string) {
  const { state, records, next, manifest } = page;
  if (
    page.exportId !== exportId ||
    !Array.isArray(records) ||
    records.length > 16 ||
    records.some((row) => 'accountId' in row && row.accountId !== accountId)
  )
    throw invalidExport();
  if (state === 'collecting') {
    // The cursor can advance over withheld records even when the page is empty.
    if (!Value.Check(cursor, next) || manifest !== null) throw invalidExport();
  } else if (state === 'ready') {
    if (next !== null || !manifest || !matchesCapture(manifest, exportId)) throw invalidExport();
  } else if (!stopped.has(state) || records.length || next !== null || manifest !== null) throw invalidExport();
  return { exportId, state, records, next, manifest };
}

export function libraryTools(context: AgentContext, allowLibraryExport: boolean) {
  const shelf = [
    continueTool(context),
    ...libraryEntryTools(context),
    ...labelTools(context),
    ...libraryStatusProposalTools(context),
    ...readingShelfTools(context),
    ...progressTools(context),
    ...historyTools(context),
    insightsTool(context),
    ...readingDayTools(context),
    ...readingGoalTools(context),
    ...feedbackTools(context),
    ...hostedReadingTools(context),
    ...copyTools(context),
    ...collectionDesignationTools(context),
  ];
  if (allowLibraryExport !== true) return shelf;
  const capture = (exportId: string) => context.kernel().libraryExports({ id: exportId });
  return [
    ...shelf,
    tool(
      'library_export_create',
      'Start a private Library capture only after confirming the trusted host may receive private records. Keep the original UUID key for a lost reply. Use first as the initial page cursor.',
      t.Object({ key: id, permissionConfirmed: t.Literal(true) }, closed),
      async ({ key }) => status(result(await context.kernel().libraryExports.post(undefined, command(key)))),
      { access: 'draft', operations: ['library_export.create'] },
    ),
    tool(
      'library_export_status',
      'Check the named capture. Recover first to replay lost pages, even after the status reaches ready.',
      t.Object({ exportId: id }, closed),
      async ({ exportId }) => status(result(await capture(exportId).get()), exportId),
      { access: 'draft', operations: ['library_export.get'] },
      'read',
    ),
    tool(
      'library_export_page',
      'Send one page of private records to the trusted host. Use first or next from this exportId, even after an empty page. Only a ready page with a manifest completes the stream.',
      t.Object({ exportId: id, cursor }, closed),
      async ({ exportId, cursor }) => {
        const page = result(await capture(exportId).pages.get({ query: { cursor } }));
        return exportPage(page, exportId, context.account());
      },
      { access: 'draft', operations: ['library_export.page'] },
      'read',
    ),
    tool(
      'library_export_cancel',
      'After confirmation invalidate this capture and its cursors. Source records remain intact. Check status by exportId after a lost reply.',
      t.Object({ exportId: id, cancelConfirmed: t.Literal(true) }, closed),
      async ({ exportId }) => {
        const cancelled = status(result(await capture(exportId).delete()), exportId);
        if (cancelled.state !== 'cancelled' && cancelled.state !== 'expired') throw invalidExport();
        return cancelled;
      },
      { access: 'draft', operations: ['library_export.cancel'] },
      'replace',
    ),
  ];
}

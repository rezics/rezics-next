import type { CatalogueReport } from '../../moderation/catalogue-reports-read';
import type { FakeRoute } from '../fake-modules';

export const headers = { 'cache-control': 'private, no-store' };
export const unavailable = { status: 404, code: 'not_found', headers };
export function admitted(request: Request) {
  return request.headers.get('authorization') === 'Bearer recorded-story-token';
}

export function catalogueCommands(
  current: () => { rows: CatalogueReport[]; hidden: Set<string> } | undefined,
): FakeRoute[] {
  return [
    {
      method: 'POST',
      path: /^\/v1\/subjects\/([^/]+):(hide|restore)$/,
      story: ({ request, match }) => {
        const active = current();
        if (
          !active ||
          !match ||
          !active.rows.some((row) => row.target.kind === 'subject' && row.target.id === match[1])
        )
          return;
        if (!admitted(request)) return unavailable;
        const subject = match[1]!;
        const hide = match[2] === 'hide';
        if (hide) {
          active.hidden.add(subject);
          // A later report read observes the projected outcome. Restoration never reopens a report.
          for (const report of active.rows) {
            if (report.target.id !== subject || report.outcome) continue;
            report.outcome = 'actioned';
            report.resolvedAt = new Date().toISOString();
          }
        } else active.hidden.delete(subject);
        return { status: 200, subject, visibility: hide ? 'hidden' : 'visible', headers };
      },
    },
    {
      method: 'POST',
      path: /^\/v1\/reports\/([^/]+):dismiss$/,
      story: ({ request, match }) => {
        const report = current()?.rows.find((row) => row.id === match?.[1]);
        if (!report) return;
        if (!admitted(request)) return unavailable;
        if (report.outcome) return { status: 409, code: 'conflict', headers };
        report.outcome = 'dismissed';
        report.resolvedAt = new Date().toISOString();
        return { status: 200, reportId: report.id, outcome: report.outcome, headers };
      },
    },
  ];
}

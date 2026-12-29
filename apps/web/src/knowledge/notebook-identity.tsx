import { ResourceIdentifier } from '../resource-identifier';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { fullDateTime } from '@rezics/ui/relative-time';
import { ResourceDetails } from '../resource-details';
import { m } from '../paraglide/messages.js';
import type { KnowledgeNotebookRow } from './navigation-read';

/** Only compare the notebook identities in the current admitted window. */
export function notebookChoices(rows: readonly KnowledgeNotebookRow[], locale: string) {
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const records = rows.map((row) => ({ row, date: dates.format(new Date(row.createdAt)) }));
  const byTitle = identityPeers(
    records,
    ({ row }) => row.notebookId,
    ({ row }) => [row.title],
  );
  const byDate = identityPeers(
    records,
    ({ row }) => row.notebookId,
    ({ row, date }) => [row.title, date],
  );
  return records.map(({ row, date }) => {
    const reference = byDate.has(row.notebookId)
      ? shortenIdentifier(row.notebookId, byDate.get(row.notebookId))
      : undefined;
    const detail = byTitle.has(row.notebookId) ? [date, reference].filter(Boolean).join(' · ') : '';
    return { row, date, reference, detail };
  });
}

type NotebookChoice = ReturnType<typeof notebookChoices>[number];

export function NotebookClue({ choice, locale }: { choice: NotebookChoice; locale: string }) {
  const { row, date, reference, detail } = choice;
  if (!detail) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 text-sm font-normal text-muted-foreground tabular-nums">
      <time dateTime={row.createdAt}>{m.notes_export_created({ date }, { locale: locale as never })}</time>
      {reference && <bdi className="font-mono text-xs">{reference}</bdi>}
    </span>
  );
}

export function NotebookInformation({
  notebookId,
  locale,
  choice,
}: {
  notebookId: string;
  locale: string;
  choice?: NotebookChoice;
}) {
  const options = { locale: locale as never };
  const label = m.knowledge_workspace_notebook_details({}, options);
  const triggerLabel = [label, choice?.row.title, choice?.detail].filter(Boolean).join(' · ');
  return (
    <ResourceDetails label={label} triggerLabel={triggerLabel} locale={locale}>
      {choice && (
        <>
          <p className="font-medium" dir="auto">
            {choice.row.title}
          </p>
          <p className="text-sm">
            {m.knowledge_organization_notebook_created({}, options)} ·{' '}
            <time dateTime={choice.row.createdAt}>{fullDateTime(choice.row.createdAt, locale)}</time>
          </p>
        </>
      )}
      <p className="text-sm font-medium">{m.knowledge_private_notebook_id({}, options)}</p>
      <ResourceIdentifier value={notebookId} locale={locale} label={m.knowledge_private_notebook_id({}, options)} />
    </ResourceDetails>
  );
}

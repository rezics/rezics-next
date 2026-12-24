import { useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { ShortIdentifier, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ResourceDetailsDialog } from '../resource-details';
import { m } from '../paraglide/messages.js';
import type { KnowledgeNotebookRow } from './navigation-read';

/** Only compare the notebook identities in the current admitted window. */
export function notebookChoices(rows: readonly KnowledgeNotebookRow[], locale: string) {
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const titles = new Map<string, number>();
  const groups = new Map<string, string[]>();
  return rows
    .map((row) => {
      const date = dates.format(new Date(row.createdAt));
      const key = JSON.stringify([row.title, date]);
      const group = groups.get(key) ?? [];
      group.push(row.notebookId);
      groups.set(key, group);
      titles.set(row.title, (titles.get(row.title) ?? 0) + 1);
      return { row, group, date };
    })
    .map(({ row, group, date }) => ({
      row,
      date,
      repeated: titles.get(row.title)! > 1,
      reference: group.length > 1 ? shortenIdentifier(row.notebookId, group) : undefined,
    }));
}

export function NotebookInformation({ notebookId, locale }: { notebookId: string; locale: string }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const options = { locale: locale as never };
  const label = m.knowledge_workspace_notebook_details({}, options);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        ref={trigger}
        aria-label={label}
        aria-haspopup="dialog"
        title={label}
        onClick={() => setOpen(true)}
      >
        <Info aria-hidden />
      </Button>
      <ResourceDetailsDialog label={label} locale={locale} triggerRef={trigger} open={open} onOpenChange={setOpen}>
        <p className="text-sm font-medium">{m.knowledge_private_notebook_id({}, options)}</p>
        <ShortIdentifier
          value={notebookId}
          labels={{
            copy: m.classification_id_copy({}, options),
            copied: m.classification_id_copied({}, options),
            failed: m.classification_id_failed({}, options),
            inspect: m.classification_id_inspect({}, options),
            collapse: m.classification_id_hide({}, options),
          }}
        />
      </ResourceDetailsDialog>
    </>
  );
}

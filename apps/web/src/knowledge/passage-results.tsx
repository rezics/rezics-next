import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Link } from '@tanstack/react-router';
import { Search } from 'lucide-react';
import { useId, type RefObject } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { validBodyQuery, type BodyRow } from './body-read';
import { knowledgeControl } from './workspace';

export function PassageQuery({
  locale,
  scope,
  field,
  draft,
  edit,
  searching,
  submit,
}: {
  locale: string;
  scope: string;
  field: RefObject<HTMLInputElement | null>;
  draft: string;
  edit: (value: string) => void;
  searching: boolean;
  submit: (q: string) => void;
}) {
  const options = { locale: locale as never };
  const id = useId();
  const label = m.knowledge_body_open({}, options);
  return (
    <form
      role="search"
      aria-label={label}
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (validBodyQuery(draft) && !searching) submit(draft.trim());
      }}
    >
      <label htmlFor={id} className="block font-medium">
        {scope}
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          id={id}
          ref={field}
          type="search"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={256}
          className="ui-control min-w-0 flex-1 basis-40"
          value={draft}
          onChange={(event) => {
            edit(event.currentTarget.value);
          }}
        />
        <Button type="submit" disabled={!validBodyQuery(draft) || searching} className={knowledgeControl}>
          <Search aria-hidden />
          {m.search_submit({}, options)}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        {draft.trim() && !validBodyQuery(draft)
          ? m.knowledge_body_invalid({}, options)
          : m.knowledge_body_hint({}, options)}
      </p>
    </form>
  );
}

export function PassageLinks({
  notebookId,
  locale,
  rows,
  selected,
  selectedId,
  active,
  open,
}: {
  notebookId: string;
  locale: string;
  rows: BodyRow[];
  selected: RefObject<HTMLAnchorElement | null>;
  selectedId: string | undefined;
  active: () => boolean;
  open: (row: BodyRow) => void;
}) {
  const options = { locale: locale as never };
  const peers = rows.map((row) => row.documentId);
  return (
    <ul className="min-w-0 divide-y divide-border border-y border-border empty:hidden">
      {rows.map((row) => (
        <li key={row.documentId} className="flex min-w-0 items-start gap-2">
          <Link
            to="/knowledge/notebooks/$notebookId/documents/$documentId"
            params={{ notebookId, documentId: row.documentId }}
            preload={false}
            ref={selectedId === row.documentId ? selected : undefined}
            className="group min-w-0 flex-1 scroll-mt-20 space-y-1 rounded-sm py-3 hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring sm:px-2"
            onClick={(event) => {
              if (!active()) return event.preventDefault();
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              open(row);
            }}
          >
            <h2 className="font-semibold leading-snug group-hover:underline">
              <bdi>{row.title}</bdi>
            </h2>
            <bdi className="block whitespace-pre-wrap leading-relaxed">
              {row.before}
              <mark className="rounded-sm bg-primary px-0.5 text-primary-foreground">{row.text}</mark>
              {row.after}
            </bdi>
          </Link>
          <ResourceIdentifier
            value={row.documentId}
            peers={peers}
            locale={locale}
            label={m.knowledge_private_document_id({}, options)}
            className="mt-3 text-xs text-muted-foreground"
          />
        </li>
      ))}
    </ul>
  );
}

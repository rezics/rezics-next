import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { PlusIcon } from 'lucide-react';
import type { IsbnEdition } from '../../books/catalogue/isbn-intake';
import { IsbnEditionFacts, readIsbnEditionFacts } from '../../features/catalogue/isbn-edition-facts';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { readCopiesCurrent } from '../copies-actions';
import { matchesCopiesRead } from '../copies-current-match';
import type { CopiesOrigin, CopyForm } from '../copies-page';
import { copiesAddress } from '../copies-query';
import type { CopiesPageData } from '../copies-read';
import { InventoryLoan, useInventoryLoans } from '../copy-inventory-loans';

export type Receipt = { id: string; title?: string };
type Facts = Awaited<ReturnType<typeof readIsbnEditionFacts>>;
type Props = {
  isbn: string;
  edition: IsbnEdition;
  origin: CopiesOrigin;
  Editor: typeof CopyForm;
  onSaved(receipt: Receipt): void;
  retry(): void;
};

export function Edition(props: Props) {
  const {
    edition,
    isbn,
    origin: { isCurrent },
    retry,
  } = props;
  const locale = getLocale();
  const [facts, setFacts] = useState<Facts>();
  useEffect(() => {
    if (!isCurrent('copy.list')) return;
    const operation = new AbortController();
    void readIsbnEditionFacts(edition.id, isbn, locale, operation.signal)
      .catch(() => null)
      .then((value) => {
        if (!operation.signal.aborted && isCurrent('copy.list')) setFacts(value);
      });
    return () => operation.abort();
  }, [edition.id, isbn, locale, isCurrent]);
  if (facts === undefined) return <p role="status">{m.library_copy_lookup_loading()}</p>;
  if (!facts)
    return (
      <div role="status" className="space-y-2">
        <p>{m.library_scan_unverified()}</p>
        <Button className="ui-control" variant="outline" onClick={retry}>
          {m.subject_view_retry()}
        </Button>
      </div>
    );
  return (
    <div className="grid items-start gap-5 text-sm md:grid-cols-2 md:gap-8">
      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-x-2">
          <h2 className="text-xl font-semibold" lang={facts.title.lang}>
            {facts.title.text || edition.label || m.subject_value_unlabelled()}
          </h2>
          <ResourceIdentifier value={edition.id} label={m.content_edition_heading()} />
        </div>
        <IsbnEditionFacts page={facts} locale={locale} />
      </section>
      <Holdings {...props} facts={facts} />
    </div>
  );
}

function Holdings({ origin, edition, isbn, facts, Editor, onSaved }: Props & { facts: NonNullable<Facts> }) {
  const locale = getLocale();
  const { viewer, isCurrent } = origin;
  const [request, setRequest] = useState<{ cursor?: string }>({});
  const [page, setPage] = useState<CopiesPageData | null>();
  const [editing, setEditing] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const receipt = useRef<Receipt | null>(null);
  const loans = useInventoryLoans(origin, page?.copies ?? []);
  useEffect(() => {
    if (!viewer || !isCurrent('copy.list')) return;
    const operation = new AbortController();
    const data = { subjectId: edition.id, kind: 'physical', ...request };
    const address = copiesAddress(data, locale);
    const finish = (value: CopiesPageData | null) => {
      if (!operation.signal.aborted && isCurrent('copy.list')) setPage(value);
    };
    if (address.issue) finish(null);
    else
      void readCopiesCurrent({ data, signal: operation.signal })
        .then((value) => {
          finish(matchesCopiesRead(value, viewer, address) ? value.page : null);
        })
        .catch(() => finish(null));
    return () => operation.abort();
  }, [viewer, isCurrent, edition.id, request, locale]);
  function read(next: { cursor?: string }) {
    if (!isCurrent('copy.list') || editing) return;
    setPage(undefined);
    setRequest(next);
  }
  if (page === undefined) return <p role="status">{m.candidate_loading()}</p>;
  if (!page || page.inventoryState)
    return (
      <div className="space-y-2">
        <p role="status">
          {page?.inventoryState === 'forbidden' ? m.library_copy_inventory_forbidden() : m.library_scan_unavailable()}
        </p>
        <Button className="ui-control" variant="outline" onClick={() => read({ ...request })}>
          {m.subject_view_retry()}
        </Button>
      </div>
    );
  const physical = page.profile?.kinds.find((kind) => kind.id === 'physical');
  const owned = physical?.statuses.find((status) => status.id === 'owned');
  const subject = page.selectedSubject;
  const later = Boolean(request.cursor && !page.cursorRestarted);
  const empty = !later && !page.next && !page.copies.length;
  const ids = page.copies.map((copy) => copy.id);
  const ready = page.copies.every((copy) => loans.forCopy(copy.id) !== undefined);
  return (
    <section className="min-w-0 space-y-3">
      <h2 className="text-base font-semibold">{m.library_scan_holdings()}</h2>
      {page.cursorRestarted && <p role="status">{m.library_copies_address_cursor_restarted()}</p>}
      {!page.copies.length && <p role="status">{empty ? m.library_scan_empty() : m.library_copy_page_empty()}</p>}
      {loans.notice}
      {page.copies.length > 0 && (
        <ul className="divide-y border-y">
          {page.copies.map((copy) => (
            <li key={copy.id} className="space-y-1 py-3">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span>
                  {m.library_copy_status()} ·{' '}
                  <bdi className="font-medium" lang={copy.statusLabelLanguage}>
                    {copy.statusLabel || copy.status}
                  </bdi>
                </span>
                <ResourceIdentifier value={copy.id} peers={ids} label={m.library_loans_copy_id()} />
              </div>
              <InventoryLoan loan={loans.forCopy(copy.id)} />
              {copy.location && <p className="whitespace-pre-wrap">{copy.location}</p>}
              {copy.note && <p className="whitespace-pre-wrap text-muted-foreground">{copy.note}</p>}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {later && (
          <Button variant="outline" className="ui-control" onClick={() => read({})}>
            {m.library_entries_first_page()}
          </Button>
        )}
        {page.next && (
          <Button variant="outline" className="ui-control" onClick={() => read({ cursor: page.next! })}>
            {m.library_configured_next_copies()}
          </Button>
        )}
      </div>
      {physical && owned && subject?.type === 'bf:Instance' ? (
        <>
          {isCurrent('copy.create') && (
            <Button
              className="ui-control"
              disabled={!ready}
              ref={launcher}
              onClick={() => {
                if (isCurrent('copy.create')) setEditing(true);
              }}
            >
              <PlusIcon aria-hidden="true" />
              {empty ? m.library_copy_add() : m.library_scan_another()}
            </Button>
          )}
          {editing && (
            <Editor
              subjectId={edition.id}
              selectedSubject={subject}
              editionContext={
                <div className="space-y-2 text-sm">
                  <p>
                    {physical.label} · {'ISBN ' + isbn}{' '}
                    <ResourceIdentifier value={edition.id} label={m.content_edition_heading()} />
                  </p>
                  <IsbnEditionFacts page={facts} locale={locale} />
                </div>
              }
              profile={{ kinds: [{ ...physical, statuses: [owned] }] }}
              originating={origin}
              addKey={page.addKey}
              finalFocus={() => (receipt.current ? false : launcher.current || false)}
              onClose={() => {
                setEditing(false);
                if (receipt.current) onSaved(receipt.current);
              }}
              onCreated={(copy, matches) => {
                receipt.current = {
                  id: copy.id,
                  ...(matches ? { title: facts.title.text || edition.label || m.subject_value_unlabelled() } : {}),
                };
              }}
              onKey={() => {}}
              onSaved={() => {}}
              onRemoved={() => {}}
            />
          )}
        </>
      ) : (
        <p role="status">{m.library_copy_unsupported()}</p>
      )}
    </section>
  );
}

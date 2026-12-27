import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { PlusIcon } from 'lucide-react';
import type { IsbnEdition } from '../../books/catalogue/isbn-intake';
import {
  IsbnEditionDistinction,
  IsbnEditionFacts,
  readIsbnEditionFacts,
} from '../../features/catalogue/isbn-edition-facts';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { readCopiesCurrent } from '../copies-actions';
import { matchesCopiesRead } from '../copies-current-match';
import type { CopiesOrigin, CopyForm } from '../copies-page';
import { copiesAddress } from '../copies-query';
import type { CopiesPageData } from '../copies-read';
import { CopyTextReader } from '../copy-inventory-review/text-reader';
import { InventoryLoan, useInventoryLoans } from '../copy-inventory-loans';

export type Receipt = { id: string; title?: string; editionId?: string };
type Facts = Awaited<ReturnType<typeof readIsbnEditionFacts>>;
type Props = {
  isbn: string;
  edition: IsbnEdition;
  peers: string[];
  origin: CopiesOrigin;
  Editor: typeof CopyForm;
  onSaved(receipt: Receipt): void;
  retry(): void;
};

function useEditionFacts(edition: IsbnEdition | undefined, isbn: string, isCurrent: CopiesOrigin['isCurrent']) {
  const locale = getLocale();
  const [facts, setFacts] = useState<Facts>();
  useEffect(() => {
    if (!edition || !isCurrent('copy.list')) return;
    const operation = new AbortController();
    void readIsbnEditionFacts(edition.id, isbn, locale, operation.signal)
      .catch(() => null)
      .then((value) => {
        if (!operation.signal.aborted && isCurrent('copy.list')) setFacts(value);
      });
    return () => operation.abort();
  }, [edition, isbn, locale, isCurrent]);
  return facts;
}

// The parent replaces this pair on each new lookup or change of page.
export function Editions({
  choices,
  offset,
  ...props
}: Omit<Props, 'edition' | 'peers'> & { choices: readonly IsbnEdition[]; offset: number }) {
  const {
    isbn,
    origin: { isCurrent },
  } = props;
  const locale = getLocale();
  const [chosen, choose] = useState<number | undefined>(choices.length === 1 ? 0 : undefined);
  const readings = [
    useEditionFacts(choices[offset], isbn, isCurrent),
    useEditionFacts(choices[offset + 1], isbn, isCurrent),
  ];
  const peers = choices.map((item) => item.id);
  const edition = chosen === undefined ? undefined : choices[offset + chosen];
  const facts = chosen === undefined ? undefined : readings[chosen];
  return (
    <>
      {choices.length > 1 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {choices.slice(offset, offset + 2).map((item, i) => {
            const reading = readings[i];
            return (
              <li key={item.id} className="flex min-w-0 items-center gap-2">
                <Button
                  variant={i === chosen ? 'secondary' : 'outline'}
                  className="ui-control h-auto min-w-0 flex-1 justify-start rounded-xl whitespace-normal py-2 text-start"
                  aria-pressed={i === chosen}
                  onClick={() => isCurrent('copy.list') && choose(i)}
                >
                  <span>{offset + i + 1}</span>
                  <span className="min-w-0 space-y-1">
                    <bdi>{item.label || m.subject_value_unlabelled()}</bdi>
                    {reading && <IsbnEditionDistinction page={reading} locale={locale} />}
                  </span>
                </Button>
                <ResourceIdentifier value={item.id} peers={peers} label={m.content_edition_heading()} />
              </li>
            );
          })}
        </ul>
      )}
      {edition && <Edition key={edition.id} {...props} edition={edition} peers={peers} facts={facts} />}
    </>
  );
}

function Edition({ facts, ...props }: Props & { facts: Facts | undefined }) {
  const { edition, retry } = props;
  const locale = getLocale();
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
    <div className="grid items-start gap-3 text-sm md:grid-cols-2 md:gap-8">
      <section className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-x-2">
          <h2 className="text-xl font-semibold" lang={facts.title.lang}>
            {facts.title.text || edition.label || m.subject_value_unlabelled()}
          </h2>
          <ResourceIdentifier value={edition.id} peers={props.peers} label={m.content_edition_heading()} />
        </div>
        <IsbnEditionFacts printingOnly page={facts} locale={locale} />
      </section>
      <Holdings {...props} facts={facts} />
    </div>
  );
}

function Holdings({ peers, origin, edition, isbn, facts, Editor, onSaved }: Props & { facts: NonNullable<Facts> }) {
  const locale = getLocale();
  const { viewer, isCurrent } = origin;
  const [request, setRequest] = useState<{ cursor?: string }>({});
  const [page, setPage] = useState<CopiesPageData | null>();
  const [editing, setEditing] = useState(false);
  const focusResult = useRef(false);
  const result = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (focusResult.current && page !== undefined) {
      focusResult.current = false;
      result.current?.focus();
      result.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [page]);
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
    focusResult.current = true;
    setPage(undefined);
    setRequest(next);
  }
  if (page === undefined) return <p role="status">{m.candidate_loading()}</p>;
  if (!page || page.inventoryState)
    return (
      <div className="space-y-2">
        <h2 ref={result} tabIndex={-1} className="scroll-mt-20">
          {m.library_scan_holdings()}
        </h2>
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
      <h2 ref={result} tabIndex={-1} className="scroll-mt-20 text-base font-semibold">
        {m.library_scan_holdings()}
      </h2>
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
              {copy.location && (
                <CopyTextReader
                  layout="location"
                  value={copy.location}
                  label={m.library_copy_location()}
                  expandLabel={m.library_copy_note_reader_expand_location()}
                  collapseLabel={m.library_copy_note_reader_collapse_location()}
                />
              )}
              {copy.note && (
                <CopyTextReader
                  layout="note"
                  value={copy.note}
                  label={m.library_copy_note()}
                  expandLabel={m.library_copy_note_reader_expand_note()}
                  collapseLabel={m.library_copy_note_reader_collapse_note()}
                />
              )}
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
              className="ui-control scroll-mb-24"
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
                    {physical.label} · {owned.label} · ISBN {isbn}{' '}
                    <ResourceIdentifier value={edition.id} peers={peers} label={m.content_edition_heading()} />
                  </p>
                  <IsbnEditionFacts printingOnly page={facts} locale={locale} />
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
                  ...(matches && peers.length > 1 ? { editionId: edition.id } : {}),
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
        <div role="status">
          <p>{subject ? m.library_copy_unsupported() : m.library_copy_profile_unavailable()}</p>
          <Button variant="link" className="ui-control px-0" onClick={() => read({ ...request })}>
            {m.subject_view_retry()}
          </Button>
        </div>
      )}
    </section>
  );
}

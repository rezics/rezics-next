import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { RealmBookLabelChange, RealmBookLabelPage, RealmBookLabelQuery } from '@rezics/client';
import { ChoiceField } from '@rezics/ui/choice-field';
import { EntityPicker, type EntityPickerSearch, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { identifierPreview, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ExternalLink, UsersRound } from 'lucide-react';
import type { RealmLabelRead, RealmLabelWrite } from '../../../community/realm-book-label-actions';
import { classificationHref } from '../../../community/realm-community/linked-subject-address';
import { useOperationAdmission, usePublicDiscussionAdmission } from '../../../kernel/exposure';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { VisitedPageNavigation } from '../../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../../search/visited-pages';
import { subjectHref } from '../../../subject/subject-href';
import { RealmPicker, type RealmChoice } from '../../../community/realm-picker';
import { realmReference } from '../../../community/realm-place';

export type RealmLabelTransport = {
  canWrite: boolean;
  viewer: string;
  read: (realm: string, query: RealmBookLabelQuery, signal: AbortSignal) => Promise<RealmLabelRead>;
  change: (realm: string, change: RealmBookLabelChange, key: string) => Promise<RealmLabelWrite>;
  search: EntityPickerSearch;
};
type Props = { book: string; title: string; transport: RealmLabelTransport };
type Position = { cursor?: string; trail: PageTrail };
type Destination = {
  realmId: string;
  property: RealmBookLabelQuery['property'];
  labels: Position;
  realmPreview?: RealmChoice['preview'];
  concept?: {
    id: string;
    books?: Position;
    fromSearch?: boolean;
    preview?: NonNullable<EntityPickerSubject['distinction']>['preview'];
  };
};
type Request = { realm: string; change: RealmBookLabelChange; key: string };
type Operation = { writing: true } | { writing: false; destination: Destination; retry: Request | undefined };
type Failure = 'denied' | 'unavailable' | 'conflict' | 'restart';

function first(): Position {
  return { trail: startTrail(undefined) };
}

function firstPage(destination: Destination): Destination {
  return destination.concept?.books
    ? { ...destination, concept: { ...destination.concept, books: first() } }
    : { ...destination, labels: first() };
}

function subjectQuery(book: string, { property, labels, concept }: Destination): RealmBookLabelQuery {
  const cursor = concept ? concept.books?.cursor : labels.cursor;
  return {
    property,
    ...(concept?.books ? {} : { bookId: book }),
    ...(concept ? { conceptId: concept.id } : {}),
    ...(cursor ? { cursor } : {}),
  };
}

export function RealmBookLabelView({ book, title, transport }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outline"
        size="sm"
        type="button"
        className="ui-control-sm"
        ref={trigger}
        onClick={() => setOpen(true)}
      >
        <UsersRound className="size-4" aria-hidden />
        {m.realm_book_label_title()}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        title={m.realm_book_label_title()}
        description={<bdi className="sr-only">{title}</bdi>}
        closeLabel={m.library_entry_reading_close()}
        finalFocus={() => trigger.current ?? false}
        className="sm:max-w-xl"
      >
        {open && <LabelVisit book={book} title={title} transport={transport} />}
      </ResponsiveDialog>
    </>
  );
}

function LabelVisit({ book, title, transport }: Props) {
  const [property, setProperty] = useState<Destination['property']>('schema:genre');
  const [where, setWhere] = useState<Destination>();
  const [page, setPage] = useState<RealmBookLabelPage>();
  const [failure, setFailure] = useState<Failure>();
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState<Request>();
  const pending = useRef<(Operation & { controller: AbortController }) | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const restore = useRef<string | undefined>(undefined);
  const leave = useEffectEvent((hidden: boolean) => {
    if ((!where && !pending.current) || pending.current?.writing) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && area.current?.contains(active))
      restore.current ??= active.dataset.return ?? (active.matches('input[role="combobox"]') ? 'search' : undefined);
    if (hidden) {
      pending.current?.controller.abort();
      setPage(undefined);
    }
  });
  const resume = useEffectEvent(() => {
    const operation = pending.current;
    if (operation?.writing) return;
    // A command may have settled while hidden, before React rendered its follow-up read.
    if (operation) void visit(operation.destination, restore.current, operation.retry);
    else if (where && !failure) void visit(where, restore.current, uncertain);
  });
  useLayoutEffect(() => {
    // Browsers can report one return through visibility, focus and the page cache.
    let away = false;
    const blur = () => {
      away = true;
      leave(false);
    };
    const hide = () => {
      away = true;
      leave(true);
    };
    const focus = () => {
      if (!away || document.visibilityState === 'hidden') return;
      away = false;
      resume();
    };
    const visibility = () => (document.visibilityState === 'hidden' ? hide() : focus());
    window.addEventListener('blur', blur);
    window.addEventListener('focus', focus);
    window.addEventListener('pagehide', hide);
    window.addEventListener('pageshow', focus);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      pending.current?.controller.abort();
      window.removeEventListener('blur', blur);
      window.removeEventListener('focus', focus);
      window.removeEventListener('pagehide', hide);
      window.removeEventListener('pageshow', focus);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  useLayoutEffect(() => {
    if (busy || (!page && !failure)) return;
    const element =
      restore.current &&
      area.current?.querySelector<HTMLElement>(
        restore.current === 'search' ? 'input[role="combobox"]' : '[data-return="' + restore.current + '"]',
      );
    (element || area.current)?.focus();
    restore.current = undefined;
  }, [page, failure, busy]);

  function start(operation: Operation) {
    pending.current?.controller.abort();
    const controller = new AbortController();
    pending.current = { ...operation, controller };
    setBusy(true);
    setPage(undefined);
    setFailure(undefined);
    return controller.signal;
  }

  async function visit(destination: Destination, focus?: string, retry?: Request) {
    if (pending.current?.writing) return;
    const signal = start({ writing: false, destination, retry });
    setUncertain(retry);
    setWhere(destination);
    restore.current = focus;
    if (document.visibilityState === 'hidden') return;
    try {
      const result = await transport.read(destination.realmId, subjectQuery(book, destination), signal);
      if (signal.aborted) return;
      if (result.kind === 'ready') setPage(result.page);
      else setFailure(result.kind);
    } catch {
      if (!signal.aborted) setFailure('unavailable');
    } finally {
      if (!signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  async function submit(request: Request) {
    if (pending.current || !where || document.visibilityState === 'hidden') return;
    const signal = start({ writing: true });
    setUncertain(undefined);
    let outcome: RealmLabelWrite;
    try {
      outcome = await transport.change(request.realm, request.change, request.key);
    } catch {
      outcome = { kind: 'unavailable' };
    }
    if (signal.aborted) return;
    pending.current = null;
    if (outcome.kind === 'saved' || outcome.kind === 'unavailable') {
      // A fresh read can restore the pair and its permissions. Only an explicit retry may replay a command.
      await visit(where, undefined, outcome.kind === 'unavailable' ? request : undefined);
    } else {
      setFailure(outcome.kind);
      setBusy(false);
    }
  }

  function reset() {
    if (pending.current?.writing) return;
    pending.current?.controller.abort();
    pending.current = null;
    if (where) setProperty(where.property);
    setPage(undefined);
    setWhere(undefined);
    setFailure(undefined);
    setUncertain(undefined);
    setBusy(false);
    requestAnimationFrame(() => area.current?.querySelector<HTMLElement>('[data-resource-picker-trigger]')?.focus());
  }
  const link = where?.concept;
  const back = () =>
    where &&
    link &&
    visit(
      {
        realmId: where.realmId,
        realmPreview: where.realmPreview,
        property: where.property,
        labels: where.labels,
      },
      link.fromSearch ? 'search' : (link.books ? 'books-' : 'review-') + link.id,
    );
  const canWrite = !!page?.canManage && transport.canWrite;
  const label = page?.property === 'schema:genre' ? m.rw_works_genre() : m.realm_book_label_topic();
  const review = link && !link.books ? page?.items[0] : undefined;
  const position = link?.books ?? where?.labels;

  return (
    <div ref={area} tabIndex={-1} className="grid min-w-0 gap-4 text-sm wrap-anywhere outline-none">
      {!link?.books && (
        <div className="flex flex-wrap items-center gap-x-2 text-muted-foreground">
          <bdi>{page?.anchor.label ?? title}</bdi>
          <ResourceIdentifier label={m.work_franchise_kind_book()} value={book} />
        </div>
      )}
      {!where && (
        <>
          <p className="text-muted-foreground">{m.realm_book_label_scope()}</p>
          <RealmPicker
            viewer={transport.viewer}
            label={m.realm_resource_label()}
            value={null}
            onValueChange={(choice) => {
              if (choice)
                void visit({
                  realmId: choice.realmId,
                  realmPreview: choice.preview,
                  property,
                  labels: first(),
                });
            }}
          />
        </>
      )}
      {busy && <p role="status">{m.candidate_loading()}</p>}
      {failure && (
        <div className="grid gap-3">
          <p role="alert">
            {failure === 'denied'
              ? m.realm_publication_check_denied()
              : failure === 'conflict'
                ? m.realm_book_label_changed()
                : m.realm_book_label_unavailable()}
          </p>
          {uncertain && <p role="alert">{m.realm_book_label_uncertain()}</p>}
          {where && (
            <div className="flex flex-wrap gap-2">
              {failure !== 'denied' && (
                <Button
                  onClick={() => void visit(failure === 'restart' ? firstPage(where) : where, undefined, uncertain)}
                >
                  {m.exposure_reload()}
                </Button>
              )}
              {link && (
                <Button variant="outline" onClick={back}>
                  {m.subject_connections_return()}
                </Button>
              )}
              <Button variant="outline" onClick={reset}>
                {m.realm_picker_choose()}
              </Button>
            </div>
          )}
        </div>
      )}
      {page && where && position && (
        <>
          <div className="grid gap-1 border-b pb-3">
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                <strong className="basis-full text-base">
                  <bdi>{page.realm.title}</bdi>
                </strong>
                {page.realm.address && <bdi dir="ltr">{realmReference(page.realm.id, page.realm.address)}</bdi>}
                <ResourceIdentifier
                  label={m.realm_resource_label()}
                  value={page.realm.id}
                  preview={where.realmPreview}
                />
                <span className="text-muted-foreground">
                  {page.realm.visibility === 'public' ? m.realm_setup_public() : m.realm_setup_protected()}
                </span>
              </div>
              {!link && (
                <Button variant="ghost" size="sm" className="ui-control-sm" data-return="change" onClick={reset}>
                  {m.realm_publication_change()}
                </Button>
              )}
            </div>
            {!review && <p className="text-pretty text-muted-foreground">{m.realm_book_label_authorship()}</p>}
            {!link && page.realm.visibility === 'public' && <BookDiscussions realmId={page.realm.id} bookId={book} />}
          </div>
          {review ? (
            <>
              <dl className="grid gap-3">
                <div>
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="flex flex-wrap items-center gap-x-2 font-medium">
                    <bdi>{review.target.label ?? m.subject_value_unlabelled()}</bdi>
                    <ResourceIdentifier label={label} value={review.target.id} preview={link?.preview} />
                  </dd>
                </div>
              </dl>
              {!uncertain && (
                <p role="status">{review.endorsed ? m.realm_book_label_active() : m.realm_book_label_inactive()}</p>
              )}
              <p className="text-muted-foreground">{m.realm_book_label_scope()}</p>
              {uncertain && <p role="alert">{m.realm_book_label_uncertain()}</p>}
              <div className="flex flex-wrap gap-2">
                {canWrite && (
                  <Button
                    data-return="decision"
                    disabled={busy}
                    onClick={() =>
                      void submit(
                        uncertain ?? {
                          realm: where.realmId,
                          key: crypto.randomUUID(),
                          change: {
                            bookId: book,
                            conceptId: review.target.id,
                            property: page.property,
                            expectedRealmHead: page.realm.head,
                            expectedDecisionId: review.decisionId,
                            action: review.endorsed ? 'withdraw' : 'endorse',
                          },
                        },
                      )
                    }
                  >
                    {uncertain
                      ? m.contribution_retry()
                      : review.endorsed
                        ? m.realm_book_label_withdraw()
                        : m.realm_book_label_endorse()}
                  </Button>
                )}
                {uncertain && (
                  <Button variant="outline" onClick={() => void visit(where)}>
                    {m.exposure_reload()}
                  </Button>
                )}
                <Button variant="outline" data-return="back" disabled={busy} onClick={back}>
                  {m.subject_connections_return()}
                </Button>
              </div>
            </>
          ) : (
            <LabelList
              page={page}
              where={where}
              position={position}
              canWrite={canWrite}
              transport={transport}
              visit={visit}
              back={back}
            />
          )}
        </>
      )}
    </div>
  );
}

function BookDiscussions({ realmId, bookId }: { realmId: string; bookId: string }) {
  const directory = useOperationAdmission('realm.discussion_subjects', undefined, true);
  const publicDirectory = usePublicDiscussionAdmission(directory === 'denied');
  if (directory !== 'available' && publicDirectory !== 'available') return null;
  const href = classificationHref(`/${getLocale()}/realms/${realmId}`, {
    subjectType: 'schema:Book',
    subjectId: bookId,
  });
  return (
    <a
      href={href}
      data-return="discussions"
      target="_blank"
      rel="noopener noreferrer"
      className="ui-touch-target inline-flex items-center justify-self-start gap-1 text-destination hover:underline"
    >
      {m.realm_book_label_discussions()}
      <ExternalLink aria-hidden className="size-3.5 shrink-0" />
      <span className="sr-only"> · {m.books_catalogue_new_tab()}</span>
    </a>
  );
}

function LabelList({
  page,
  where,
  position,
  canWrite,
  transport,
  visit,
  back,
}: {
  page: RealmBookLabelPage;
  where: Destination;
  position: Position;
  canWrite: boolean;
  transport: RealmLabelTransport;
  visit: (destination: Destination) => Promise<void>;
  back: () => void;
}) {
  const books = page.direction === 'books';
  const property = page.property === 'schema:genre' ? m.rw_works_genre() : m.realm_book_label_topic();
  const section = books ? m.realm_book_label_books() : property;
  const peers = page.items.map((item) => item.target.id);
  return (
    <>
      {books ? (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" className="ui-control-sm" data-return="back" onClick={back}>
            {m.subject_connections_return()}
          </Button>
          <span>
            {property} · <bdi>{page.anchor.label ?? m.subject_value_unlabelled()}</bdi>
          </span>
          <ResourceIdentifier label={property} value={page.anchor.id} preview={where.concept?.preview} />
          <h3 className="w-full font-medium">{section}</h3>
        </div>
      ) : (
        <div className="grid min-w-0 items-end gap-3 sm:grid-cols-[auto_1fr]">
          <ChoiceField
            label={m.realm_book_label_type()}
            value={page.property}
            items={
              [
                { value: 'schema:genre', label: m.rw_works_genre() },
                { value: 'schema:keywords', label: m.realm_book_label_topic() },
              ] as const
            }
            onValueChange={(property) =>
              void visit({ realmId: where.realmId, realmPreview: where.realmPreview, property, labels: first() })
            }
          />
          {canWrite && (
            <div className="grid min-w-0 gap-2">
              <span className="font-medium">{m.realm_book_label_search()}</span>
              <EntityPicker
                label={m.realm_book_label_search()}
                placeholder={m.classification_search()}
                src={null}
                search={transport.search}
                inlineResults
                onValueChange={([selected]) => {
                  if (selected)
                    void visit({
                      ...where,
                      concept: { id: selected.id, fromSearch: true, preview: selected.distinction?.preview },
                    });
                }}
              />
            </div>
          )}
        </div>
      )}
      {!page.items.length && (
        <p role="status" className="text-muted-foreground">
          {books ? m.realm_book_label_books_empty() : m.realm_book_label_empty()}
        </p>
      )}
      <ul className="grid min-w-0 divide-y">
        {page.items.map(({ target }) => {
          const name = target.label ?? m.subject_value_unlabelled();
          const concept = { id: target.id, preview: identifierPreview(target.id, peers) };
          const exactName = name + ' · ' + shortenIdentifier(target.id, peers);
          return (
            <li key={target.id} className="flex min-w-0 flex-wrap items-center gap-x-2 py-2">
              <div className="flex min-w-0 flex-1 basis-40 flex-wrap items-center gap-x-1">
                {books ? (
                  <a
                    className="ui-touch-target inline-flex items-center text-destination hover:underline"
                    target="_blank"
                    rel="noopener noreferrer"
                    data-return={'book-' + target.id}
                    href={subjectHref({ id: target.id, label: name }, getLocale()).href}
                  >
                    <bdi>{name}</bdi>
                    <span className="sr-only"> · {m.books_catalogue_new_tab()}</span>
                  </a>
                ) : (
                  <Button
                    variant="link"
                    className="h-auto min-h-11 min-w-0 justify-start px-0 text-start whitespace-normal text-destination underline underline-offset-4"
                    data-return={'books-' + target.id}
                    aria-label={exactName + ' · ' + m.realm_book_label_books()}
                    onClick={() => void visit({ ...where, concept: { ...concept, books: first() } })}
                  >
                    <bdi>{name}</bdi>
                  </Button>
                )}
                <ResourceIdentifier value={target.id} label={name} peers={peers} />
              </div>
              {!books && canWrite && (
                <Button
                  variant="outline"
                  size="sm"
                  className="ui-control-sm"
                  data-return={'review-' + target.id}
                  aria-label={m.realm_publication_review_button() + ' · ' + exactName}
                  onClick={() => void visit({ ...where, concept })}
                >
                  {m.realm_publication_review_button()}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <VisitedPageNavigation
        section={section}
        current={position.cursor}
        offered={page.next}
        trail={position.trail}
        onSelect={(cursor, move) => {
          const next = {
            ...(cursor ? { cursor } : {}),
            trail: advanceTrail(position.trail, position.cursor, cursor, move),
          };
          void visit(
            books && where.concept
              ? { ...where, concept: { ...where.concept, books: next } }
              : { ...where, labels: next },
          );
        }}
      />
    </>
  );
}

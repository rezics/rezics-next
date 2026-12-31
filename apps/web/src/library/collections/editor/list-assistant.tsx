import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { isNotFound, isRedirect } from '@tanstack/react-router';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { HostedReviewGroup, type Payment } from '../../../ai/hosted-review';
import { m } from '../../../paraglide/messages.js';
import { isPlatformClosedError } from '../../../session/reading-policy';
import type { CollectionMember } from '../../reads';
import type { EditableCollectionPage } from '../reader/collection-load';
import { notePreview } from '../reading-schedule';
import {
  firstPageVisit,
  nextPageVisit,
  previousPageVisit,
  type BoundedPageVisit,
} from './collection-placement-journey/model';
import {
  draftOrder,
  listContext,
  orderEntries,
  orderLimit,
  sameList,
  sameOrderWindow,
  supportsHostOrder,
  type ListOrder,
  type OrderEntry,
  type ReadOrderPage,
} from './list-order';
import { ListOrderExchange } from './list-order-exchange';
import { ListOrderHost } from './list-order-host';
import { OrderReview } from './list-order-review';

type Props = {
  source: EditableCollectionPage;
  members: CollectionMember[];
  selected: ReadonlySet<string>;
  current: () => boolean;
  read: ReadOrderPage;
  apply: (page: EditableCollectionPage, order: NonNullable<ReturnType<typeof draftOrder>>) => boolean;
};

export function ListAssistant(props: Props) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const [basis, setBasis] = useState<Props>();
  const [payment, setPayment] = useState<Payment | null>(null);
  const open =
    !!basis &&
    basis.source === props.source &&
    basis.members === props.members &&
    basis.selected === props.selected &&
    basis.current() &&
    props.current();
  useLayoutEffect(() => {
    if (basis && !open) setBasis(undefined);
  }, [basis, open]);
  const countOnly = !props.source.filter && !props.selected.size;
  const name = countOnly ? m.ai_handoff_list_count_action() : m.ai_handoff_list_title();
  return (
    <>
      <Button
        type="button"
        variant={countOnly ? 'ghost' : 'outline'}
        className="ui-control h-auto max-w-full whitespace-normal"
        ref={opener}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          if (props.current()) setBasis(props);
        }}
      >
        {name}
      </Button>
      <ResponsiveDialog
        id={id}
        open={open}
        title={name}
        description={props.source.title}
        closeLabel={payment ? m.ai_hosted_return() : m.library_collection_cancel()}
        finalFocus={() => opener.current ?? false}
        onOpenChange={(visible) => {
          if (visible) return;
          if (payment) payment.reveal();
          else setBasis(undefined);
        }}
      >
        {open && (
          <HostedReviewGroup onPayment={setPayment}>
            <OrderSession
              {...basis}
              apply={(page, order) => {
                if (!basis.current() || !basis.apply(page, order)) return false;
                setBasis(undefined);
                return true;
              }}
            />
          </HostedReviewGroup>
        )}
      </ResponsiveDialog>
    </>
  );
}

type Window = { page: EditableCollectionPage; visit: BoundedPageVisit; entries: OrderEntry[] };
type Review = { selection: OrderEntry[]; order: ListOrder };

function OrderSession({ source, members, selected, read, current, apply }: Props) {
  const [window, setWindow] = useState<Window>();
  const [checked, setChecked] = useState<ReadonlySet<number>>(new Set());
  const [request, setRequest] = useState<OrderEntry[]>();
  const [host, setHost] = useState(false);
  const [review, setReview] = useState<Review>();
  const [checking, setChecking] = useState(false);
  const [failed, setFailed] = useState<BoundedPageVisit>();
  const [stale, setStale] = useState(false);
  const [retry, setRetry] = useState(false);
  const generation = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const filtered = !!source.filteredMembers;

  // Keep the filter under the original route. Only native manual continuations can select an edit page.
  async function verify(visit: BoundedPageVisit, sequence: number) {
    if (sequence !== generation.current || !current()) return;
    const latest = await read();
    if (sequence !== generation.current || !current() || !sameOrderWindow(source, latest)) return;
    if (!filtered) return source;
    const manual = await read({ cursor: visit.cursor });
    if (
      sequence !== generation.current ||
      !current() ||
      !sameList(source, manual) ||
      manual.filteredMembers ||
      manual.filter ||
      manual.cursor !== visit.cursor ||
      manual.firstPage !== (visit.page === 1)
    )
      return;
    return manual;
  }

  async function load(visit: BoundedPageVisit) {
    const sequence = ++generation.current;
    setWindow(undefined);
    setFailed(undefined);
    try {
      const page = await verify(visit, sequence);
      if (sequence !== generation.current) return;
      if (!page || !current()) return setStale(true);
      if (!filtered && !selected.size) {
        setWindow({ page, visit, entries: [] });
        setRequest([]);
        setHost(true);
        return;
      }
      const rows = orderEntries(source, filtered ? page.members : members);
      const entries = filtered ? rows : rows.filter(({ member }) => selected.has(member.id));
      setChecked(new Set());
      setWindow({ page, visit, entries });
      if (
        !filtered &&
        entries.length === selected.size &&
        entries.length >= 2 &&
        entries.length <= orderLimit &&
        (page.firstPage || entries[0]!.number !== 1)
      ) {
        setChecked(new Set(entries.map(({ number }) => number)));
        setRequest(entries);
      }
    } catch (error) {
      if (sequence !== generation.current) return;
      if (isNotFound(error) || isRedirect(error) || isPlatformClosedError(error)) setStale(true);
      else setFailed(visit);
    }
  }

  useLayoutEffect(() => {
    void load(firstPageVisit());
    return () => {
      generation.current++;
    };
  }, []);

  useLayoutEffect(() => {
    if (review && !stale) return;
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: 'start' });
  }, [window, request, host, review, stale]);

  async function commit(placements: Parameters<typeof draftOrder>[1]) {
    if (!window || checking || !current()) return;
    const { page, visit } = window;
    const sequence = ++generation.current;
    setChecking(true);
    setRetry(false);
    try {
      const latest = await verify(visit, sequence);
      if (sequence !== generation.current) return;
      if (!latest || !current() || !sameOrderWindow(page, latest)) return setStale(true);
      const order = draftOrder(filtered ? page.members : members, placements, page.firstPage);
      if (!order || !apply(page, order)) setStale(true);
    } catch (error) {
      if (sequence !== generation.current) return;
      if (isNotFound(error) || isRedirect(error) || isPlatformClosedError(error)) setStale(true);
      else setRetry(true);
    } finally {
      if (sequence === generation.current) setChecking(false);
    }
  }

  if (stale)
    return (
      <h3 tabIndex={-1} ref={heading} role="alert">
        {m.ai_handoff_list_changed()}
      </h3>
    );
  if (failed)
    return (
      <div className="space-y-2">
        <p role="alert">{m.ai_handoff_list_failed()}</p>
        <Button type="button" className="ui-control" onClick={() => void load(failed)}>
          {m.library_collections_retry()}
        </Button>
      </div>
    );
  if (!window) return <p role="status">{m.ai_handoff_list_checking()}</p>;
  if (review)
    return (
      <OrderReview
        retry={retry}
        entries={review.selection}
        proposed={review.order}
        checking={checking}
        onAgain={() => {
          setReview(undefined);
          setRetry(false);
        }}
        onApply={(placements) => void commit(placements)}
      />
    );
  if (!request)
    return (
      <ChooseEntries
        window={window}
        filtered={filtered}
        unavailable={!filtered && window.entries.length !== selected.size}
        load={(next) => void load(next)}
        checked={checked}
        setChecked={setChecked}
        choose={(selection, useHost) => {
          setRequest(selection);
          setHost(useHost);
        }}
      />
    );
  const context = listContext(source.revision, request);
  const titles = request.length > 0 && (
    <NativeDisclosure label={m.ai_handoff_list_selected()}>
      <ol className="grid gap-1">
        {context.items.map(({ number, title }) => (
          <li key={number}>
            {number}. <bdi>{title}</bdi>
          </li>
        ))}
      </ol>
    </NativeDisclosure>
  );
  const scopeLabel = filtered ? m.ai_handoff_list_all_filtered() : m.ai_handoff_list_all();
  const controls = (filtered || request.length > 0) && (
    <div className="flex flex-wrap gap-2 border-t pt-2">
      {request.length > 0 && !supportsHostOrder(source) && (
        <p className="text-muted-foreground">{m.ai_handoff_list_unlisted()}</p>
      )}
      {request.length > 0 && supportsHostOrder(source) && (
        <Button type="button" className="ui-control" variant="outline" onClick={() => setHost(!host)}>
          {host ? m.ai_handoff_list_selected_only() : scopeLabel}
        </Button>
      )}
      <Button
        type="button"
        className="ui-control"
        variant="ghost"
        onClick={() => {
          setRequest(undefined);
          setHost(false);
        }}
      >
        {m.ai_handoff_list_choose()}
      </Button>
    </div>
  );
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold outline-none">
        {!request.length
          ? scopeLabel
          : source.memberCount !== null
            ? m.ai_handoff_list_count({ count: request.length, total: source.memberCount })
            : m.library_collection_selection_count({ count: request.length })}
      </h3>
      {host ? (
        <>
          {titles}
          <ListOrderHost
            source={source}
            entries={request}
            current={current}
            onReview={(order) => setReview({ selection: request, order })}
          />
          {controls}
        </>
      ) : (
        <ListOrderExchange
          titles={titles}
          context={context}
          current={current}
          viewer={source.provenance?.viewerId}
          verify={async () => {
            try {
              const latest = await verify(window.visit, generation.current);
              return latest && current() && sameOrderWindow(window.page, latest) ? 'ready' : 'changed';
            } catch (error) {
              return isNotFound(error) || isRedirect(error) || isPlatformClosedError(error) ? 'changed' : 'failed';
            }
          }}
          onReview={(order) => setReview({ selection: request, order })}
        >
          {controls}
        </ListOrderExchange>
      )}
    </div>
  );
}

function ChooseEntries({
  window: { page, entries, visit },
  filtered,
  unavailable,
  load,
  choose,
  checked,
  setChecked,
}: {
  window: Window;
  filtered: boolean;
  unavailable: boolean;
  load: (visit: BoundedPageVisit) => void;
  checked: ReadonlySet<number>;
  setChecked: (checked: ReadonlySet<number>) => void;
  choose: (entries: OrderEntry[], useHost: boolean) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const previous = previousPageVisit(visit);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere">
      <h3 ref={heading} tabIndex={-1} className="font-semibold outline-none">
        {filtered ? m.ai_handoff_list_matches({ page: visit.page }) : m.ai_handoff_list_choose()}
      </h3>
      {filtered && <p className="text-muted-foreground">{m.ai_handoff_list_filtered()}</p>}
      {!page.firstPage && <p>{m.ai_handoff_list_anchor()}</p>}
      {unavailable && <p>{m.ai_handoff_list_withheld()}</p>}
      {entries.length === 0 && filtered && <p role="status">{m.ai_handoff_list_empty()}</p>}
      <ol className="min-w-0 divide-y border-t">
        {entries.map(({ number, title, member }) => (
          <li key={member.id}>
            <label className="ui-control flex cursor-pointer items-center gap-2 py-2">
              <Checkbox
                className="scroll-my-40"
                checked={checked.has(number)}
                disabled={(!page.firstPage && number === 1) || (!checked.has(number) && checked.size >= orderLimit)}
                onCheckedChange={(value) => {
                  const next = new Set(checked);
                  if (value) next.add(number);
                  else next.delete(number);
                  setChecked(next);
                }}
              />
              <span className="min-w-0 flex-1">
                <span className="font-medium">
                  {number}. <bdi>{title}</bdi>
                </span>
                {member.note && <span className="line-clamp-1 text-muted-foreground">{notePreview(member.note)}</span>}
              </span>
            </label>
          </li>
        ))}
      </ol>
      {filtered && (page.next || !page.firstPage) && (
        <div className="flex flex-wrap gap-2">
          {!page.firstPage && (
            <Button type="button" className="ui-control" variant="ghost" onClick={() => load(firstPageVisit())}>
              {m.library_collections_first_page()}
            </Button>
          )}
          {previous && previous.page > 1 && (
            <Button type="button" className="ui-control" variant="outline" onClick={() => load(previous)}>
              {m.library_collections_previous()}
            </Button>
          )}
          {page.next && (
            <Button
              type="button"
              className="ui-control"
              variant="outline"
              onClick={() => load(nextPageVisit(visit, page.next))}
            >
              {m.library_next_page()}
            </Button>
          )}
        </div>
      )}
      <div className="sticky bottom-0 grid gap-2 border-t bg-popover pt-2 after:absolute after:inset-x-0 after:top-full after:h-[max(1.5rem,env(safe-area-inset-bottom))] after:bg-popover">
        {entries.length > 0 && (
          <>
            <p role="status">{m.ai_handoff_list_limit({ count: checked.size, limit: orderLimit })}</p>
            <Button
              type="button"
              className="ui-control justify-self-start"
              disabled={checked.size < 2}
              onClick={() =>
                choose(
                  entries.filter((entry) => checked.has(entry.number)),
                  false,
                )
              }
            >
              {m.ai_handoff_list_continue()}
            </Button>
          </>
        )}
        {filtered && checked.size < 2 && (
          <Button
            type="button"
            className="ui-control justify-self-start"
            variant="outline"
            onClick={() => choose([], true)}
          >
            {m.ai_handoff_list_all_filtered()}
          </Button>
        )}
      </div>
    </div>
  );
}

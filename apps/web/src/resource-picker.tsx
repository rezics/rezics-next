import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { identifierPreview, identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import { m } from './paraglide/messages.js';
import { getLocale } from './paraglide/runtime.js';
import { ResourceIdentifier } from './resource-identifier';
import { VisitedPageNavigation } from './search/visited-page-navigation';
import { readSparseWindows, resolvedCursorPages } from './search/read-sparse-windows';
import { seenCursor, cursorPageNavigation, firstCursorPage, type CursorPage } from './search/visited-pages';

type Named = { title: string };
type WindowPage = { next: string | null };
type Reference<T> = (row: T) => { id: string; detail: string | null };
export type ResourceChoice<T> = T & {
  viewer: string | null;
  preview?: ReturnType<typeof identifierPreview> | undefined;
};
export type PickerSource<T, P, Q> = {
  page(viewer: string | null, cursor: string | undefined, signal: AbortSignal): Promise<P>;
  find(viewer: string | null, query: Q, signal: AbortSignal): Promise<T | null>;
};

export type ResourcePickerProps<T> = {
  label: string;
  emptyLabel?: string | undefined;
  viewer: string | null;
  value: ResourceChoice<T> | null;
  onValueChange: (value: ResourceChoice<T> | null) => void;
  onEditingChange?: (editing: boolean) => void;
  /** Change with the directory filter to discard its cursor, pending lookup and unconfirmed choice. */
  directoryKey?: string | undefined;
  directoryControls?: ReactNode;
  disabled?: boolean;
  errorId?: string | undefined;
  hideLabel?: boolean;
};

type Options<T, P, Q> = {
  source: PickerSource<T, P, Q>;
  items: (page: P) => readonly T[];
  reference: Reference<T>;
  parse: (input: string, origin: string) => Q | null;
  messages: {
    fallback: string;
    change: string;
    choose: string;
    clear: string;
    input: string;
    invalid: string;
    unavailable: string;
    loading: string;
    failed: string;
    retry: string;
    directory: string;
    emptyPage: string;
    empty: string;
    looking: string;
    lookup: string;
    confirm: string;
  };
};

export function PickedName<T extends Named>({
  value,
  reference,
  fallback,
}: {
  value: ResourceChoice<T>;
  reference: Reference<T>;
  fallback: string;
}) {
  const { id, detail } = reference(value);
  return (
    <>
      {value.title && <bdi>{value.title}</bdi>}
      {detail && (
        <>
          {' '}
          {value.title && '· '}
          <bdi>{detail}</bdi>
        </>
      )}
      {(value.preview || (!value.title && !detail)) && (
        <>
          {(value.title || detail) && ' '}
          <ResourceIdentifier label={fallback} preview={value.preview} value={id} />
        </>
      )}
    </>
  );
}

type Props<T, P, Q> = ResourcePickerProps<T> & Options<T, P, Q>;
// A typed address can still be a prefix. Only complete IDs or an intentional paste of
// a reference accepted by the existing first-party parser can start an implicit read.
export function suppliedReference(
  event: ChangeEvent<HTMLInputElement>,
  parse: (text: string, origin: string) => unknown,
) {
  const native = event.nativeEvent as InputEvent;
  const text = event.currentTarget.value.trim();
  return (
    !native.isComposing &&
    (native.inputType === 'insertFromPaste' ||
      /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/iu.test(text)) &&
    !!parse(text, window.location.origin)
  );
}

/** A page or exact lookup belongs to one reader and locale. Only confirmation changes the parent. */
export function ResourcePicker<T extends Named, P extends WindowPage, Q>(props: Props<T, P, Q>) {
  return <ScopedPicker {...props} key={JSON.stringify([props.viewer, getLocale()])} />;
}

function ScopedPicker<T extends Named, P extends WindowPage, Q>({
  label,
  emptyLabel,
  viewer,
  value,
  onValueChange,
  onEditingChange,
  directoryKey,
  directoryControls,
  disabled,
  errorId,
  hideLabel,
  ...options
}: Props<T, P, Q>) {
  const { messages, reference } = options;
  const selected = value?.viewer === viewer ? value : null;
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false);
  function toggle(next: boolean) {
    show(next);
    onEditingChange?.(next);
  }
  function choose(choice: ResourceChoice<T> | null) {
    if (disabled) return;
    toggle(false);
    onValueChange(choice);
  }
  return (
    <div className="grid min-w-0 gap-3" role="group" aria-labelledby={id}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        <div className="min-w-0 grow basis-24 wrap-anywhere">
          <p id={id} className={hideLabel ? 'sr-only' : 'text-sm font-medium'}>
            {label}
          </p>
          {selected ? <PickedName value={selected} reference={reference} fallback={messages.fallback} /> : emptyLabel}
        </div>
        <Button
          ref={trigger}
          data-resource-picker-trigger=""
          aria-haspopup="dialog"
          aria-expanded={open && !disabled}
          aria-invalid={!!errorId}
          aria-describedby={errorId}
          className="ui-control h-auto whitespace-normal"
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => toggle(true)}
        >
          {selected ? messages.change : messages.choose}
        </Button>
        <ResponsiveDialog
          open={open && !disabled}
          onOpenChange={toggle}
          closeLabel={m.exposure_close()}
          finalFocus={() => (trigger.current?.isConnected ? trigger.current : false)}
          title={label}
          description={<span className="sr-only">{messages.directory}</span>}
          className="sm:max-w-xl"
        >
          <div className="grid min-w-0 gap-3">
            {directoryControls}
            {open && !disabled && <ResourceOptions key={directoryKey} {...options} viewer={viewer} choose={choose} />}
            <Button variant="ghost" className="ui-control justify-self-end" type="button" onClick={() => toggle(false)}>
              {m.action_cancel()}
            </Button>
          </div>
        </ResponsiveDialog>
        {selected && (
          <Button
            type="button"
            className="ui-control h-auto max-w-full whitespace-normal"
            variant="ghost"
            disabled={disabled}
            onClick={() => choose(null)}
          >
            {messages.clear}
          </Button>
        )}
      </div>
    </div>
  );
}

function ResourceOptions<T extends Named, P extends WindowPage, Q>({
  viewer,
  source,
  items,
  reference,
  parse,
  messages,
  choose,
}: Options<T, P, Q> & {
  viewer: string | null;
  choose: (value: ResourceChoice<T>) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [typed, schedule] = useState<string>();
  const [{ pages: history, retained }, changePage] = useState(() => ({ pages: firstCursorPage(), retained: false }));
  const [read, display] = useState<{
    page: P | null;
    at: CursorPage[];
    request: CursorPage[];
    source: typeof source;
    cycle: boolean;
  }>();
  const current = read?.source === source ? read : undefined;
  const page = current?.page;
  const pendingPage = current?.request !== history;
  const [candidate, select] = useState<ResourceChoice<T> | null>(null);
  const [looking, search] = useState(false);
  const [error, report] = useState('');
  const pending = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page !== undefined || candidate || error) panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [page, candidate, error]);
  const empty = useEffectEvent((page: P) => !items(page).length);
  useEffect(() => {
    const request = new AbortController();
    void readSparseWindows({
      signal: request.signal,
      // Previous must not advance back to the page it just left if its old rows disappear.
      limit: retained ? 1 : 4,
      cursor: history.at(-1)?.cursor ?? null,
      prior: history.slice(0, -1).map(({ cursor }) => cursor),
      read: (cursor, signal) => source.page(viewer, cursor ?? undefined, signal).catch(() => null),
      next: (value) => (value && empty(value) ? value.next : null),
    }).then(
      ({ value, cursor, history: visited }) => {
        if (!request.signal.aborted)
          display({
            page: value,
            at: resolvedCursorPages(history, cursor),
            request: history,
            source,
            cycle: !!value?.next && seenCursor(visited, value.next),
          });
      },
      () => {
        if (!request.signal.aborted) display({ page: null, at: history, request: history, source, cycle: false });
      },
    );
    return () => request.abort();
  }, [source, viewer, history, retained]);
  useLayoutEffect(() => {
    edit('');
    return () => pending.current?.abort();
  }, [source]);
  useVisibleRead(typed, typed && typed === text && !looking ? 240 : null, () => void lookup());
  function edit(input: string, complete = false) {
    schedule(complete ? input : undefined);
    pending.current?.abort();
    search(false);
    select(null);
    report('');
    setText(input);
  }
  async function lookup() {
    if (looking || !text.trim()) return;
    edit(text);
    const query = parse(text, window.location.origin);
    if (!query) return report(messages.invalid);
    const request = new AbortController();
    pending.current = request;
    search(true);
    const result = await source.find(viewer, query, request.signal).catch(() => null);
    if (request.signal.aborted) return;
    search(false);
    if (!result) return report(messages.unavailable);
    select({ ...result, viewer });
  }
  const rows = page ? items(page) : [];
  const peers = identityPeers(
    rows,
    (item) => reference(item).id,
    (item) => [item.title, reference(item).detail],
  );
  const paging = cursorPageNavigation(current?.at ?? history, current?.cycle ? null : page?.next, turn);
  const cycle = !!page?.next && !paging.offered;
  function turn(pages: CursorPage[]) {
    panel.current?.focus({ preventScroll: true });
    edit('');
    const retained = !!current?.at.slice(0, -1).some((page) => page.cursor === pages.at(-1)?.cursor);
    changePage({ pages, retained });
  }
  return (
    <div ref={panel} tabIndex={-1} className="grid min-w-0 scroll-mb-24 scroll-mt-24 gap-2">
      {page === undefined || (!page && pendingPage) ? (
        <p role="status">{messages.loading}</p>
      ) : !page ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {messages.failed}
          <Button
            type="button"
            variant="outline"
            onClick={() => changePage({ pages: [...(current?.at ?? history)], retained })}
          >
            {messages.retry}
          </Button>
        </div>
      ) : (
        <>
          {rows.length > 0 ? (
            <>
              <label className="text-sm" htmlFor={id}>
                {messages.directory}
              </label>
              <ChoiceField
                disabled={pendingPage}
                id={id}
                value={text ? '' : candidate ? reference(candidate).id : ''}
                onValueChange={(value) => {
                  edit('');
                  const row = rows.find((item) => reference(item).id === value);
                  if (row) {
                    const { id } = reference(row);
                    const matches = peers.get(id);
                    select({ ...row, viewer, preview: matches && identifierPreview(id, matches) });
                  }
                }}
                items={[
                  { value: '', label: messages.choose },
                  ...rows.map((item) => {
                    const { id, detail } = reference(item);
                    const distinction =
                      (!item.title && !detail) || peers.has(id) ? shortenIdentifier(id, peers.get(id)) : '';
                    return {
                      value: id,
                      label: [item.title || messages.fallback, detail, distinction].filter(Boolean).join(' · '),
                    };
                  }),
                ]}
              />
            </>
          ) : cycle ? null : (
            <p className="text-sm text-muted-foreground">{paging.offered ? messages.emptyPage : messages.empty}</p>
          )}
          {cycle && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.member_window_cycle()}
            </p>
          )}
        </>
      )}
      {page !== undefined && (
        <>
          {page && pendingPage && (
            <span role="status" className="sr-only">
              {messages.loading}
            </span>
          )}
          <VisitedPageNavigation {...paging} section={messages.directory} busy={pendingPage} />
        </>
      )}
      <label className="text-sm" htmlFor={id + '-query'}>
        {messages.input}
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Input
          id={id + '-query'}
          className="ui-control min-w-0 grow basis-44"
          autoComplete="off"
          maxLength={2048}
          value={text}
          onChange={(event) => edit(event.target.value, suppliedReference(event, parse))}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (text.trim() && !looking) void lookup();
            }
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="ui-control"
          disabled={looking || !text.trim()}
          onClick={() => void lookup()}
        >
          {looking ? messages.looking : messages.lookup}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {candidate && (
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <p role="status" className="min-w-0 grow wrap-anywhere">
            <PickedName value={candidate} reference={reference} fallback={messages.fallback} />
          </p>
          <Button type="button" className="ui-control" onClick={() => choose(candidate)}>
            {messages.confirm}
          </Button>
        </div>
      )}
    </div>
  );
}

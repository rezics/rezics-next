import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { identifierPreview, identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { m } from './paraglide/messages.js';
import { getLocale } from './paraglide/runtime.js';
import { ResourceIdentifier } from './resource-identifier';
import { firstCursorPage, nextCursorPage, type CursorPage } from './search/visited-pages';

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
    previous: string;
    more: string;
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
        <Dialog open={open && !disabled} onOpenChange={toggle}>
          <DialogTrigger
            render={
              <Button
                data-resource-picker-trigger=""
                aria-invalid={!!errorId}
                aria-describedby={errorId}
                className="ui-control h-auto whitespace-normal"
                type="button"
                variant="outline"
                disabled={disabled}
              />
            }
          >
            {selected ? messages.change : messages.choose}
          </DialogTrigger>
          <DialogContent className="gap-3 sm:max-w-xl">
            <DialogTitle>{label}</DialogTitle>
            {directoryControls}
            {open && !disabled && <ResourceOptions key={directoryKey} {...options} viewer={viewer} choose={choose} />}
            <Button variant="ghost" className="ui-control justify-self-end" type="button" onClick={() => toggle(false)}>
              {m.action_cancel()}
            </Button>
          </DialogContent>
        </Dialog>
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
  const [history, changePage] = useState(() => firstCursorPage());
  const [page, display] = useState<P | null>();
  const [candidate, select] = useState<ResourceChoice<T> | null>(null);
  const [looking, search] = useState(false);
  const [error, report] = useState('');
  const pending = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page !== undefined || candidate || error) panel.current?.scrollIntoView?.({ block: 'nearest' });
  }, [page, candidate, error]);
  useEffect(() => {
    const request = new AbortController();
    display(undefined);
    void source.page(viewer, history.at(-1)?.cursor, request.signal).then(
      (result) => {
        if (!request.signal.aborted) display(result);
      },
      () => {
        if (!request.signal.aborted) display(null);
      },
    );
    return () => request.abort();
  }, [source, viewer, history]);
  useEffect(() => () => pending.current?.abort(), []);
  function edit(input: string) {
    pending.current?.abort();
    search(false);
    select(null);
    report('');
    setText(input);
  }
  async function lookup() {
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
  const next = page?.next ? nextCursorPage(history, page.next) : undefined;
  const cycle = !!page?.next && !next;
  function turn(pages: CursorPage[]) {
    panel.current?.focus({ preventScroll: true });
    edit('');
    display(undefined);
    changePage(pages);
  }
  return (
    <div ref={panel} tabIndex={-1} className="grid min-w-0 scroll-mb-24 scroll-mt-24 gap-2">
      {page === undefined ? (
        <p role="status">{messages.loading}</p>
      ) : !page ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {messages.failed}
          <Button type="button" variant="outline" onClick={() => changePage([...history])}>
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
            <p className="text-sm text-muted-foreground">{next ? messages.emptyPage : messages.empty}</p>
          )}
          {cycle && (
            <p role="status" className="text-sm text-muted-foreground">
              {m.member_window_cycle()}
            </p>
          )}
        </>
      )}
      {page !== undefined && (history.at(-1)?.cursor || next) && (
        <div className="flex flex-wrap gap-2">
          {(history[0]?.cursor || cycle || !page) && (
            <Button type="button" variant="ghost" onClick={() => turn(firstCursorPage())}>
              {m.library_collections_first_page()}
            </Button>
          )}
          {history.length > 1 && (
            <Button type="button" variant="ghost" onClick={() => turn(history.slice(0, -1))}>
              {messages.previous}
            </Button>
          )}
          {next && (
            <Button type="button" variant="ghost" onClick={() => turn(next)}>
              {messages.more}
            </Button>
          )}
        </div>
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
          onChange={(event) => edit(event.target.value)}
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

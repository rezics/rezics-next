import { WishAlertEditor } from './wish-alerts/editor';
import { ListTodo, ListCheck, ListPlus } from 'lucide-react';
import { Menu } from '@rezics/ui/menu';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { QueryClientContext, useQueryClient } from '@tanstack/react-query';
import { type ReactNode, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { browserObservation } from '../reader/lifetime/index';
import { useSession } from '../session/query';
import { shelfHref } from './shelf/shelf-params';
import { subjectLabelInputIssue, subjectLabelInputLimit } from './subject-label-input.ts';
import type { LibraryLabelSummary, SubjectLabel } from './subject-labels.ts';
import type { WishCreation, WishRead } from './wish-actions';

type Choice = {
  subjectId: string;
  subjectType: string;
  assignments: SubjectLabel[];
  panel?:
    | {
        render: (wish: ReactNode, assignmentId?: string) => ReactNode;
        onOpenChange: (open: boolean) => void;
      }
    | undefined;
  blocked: boolean;
  add: (label: LibraryLabelSummary) => void;
  remove: (label: SubjectLabel, trigger: HTMLButtonElement) => void;
};

type WishListProps = {
  host?: HTMLElement | null | undefined;
  locale: string;
  compact?: boolean;
  viewer?: string | undefined;
  choice?: Choice;
};

export function WishList(props: WishListProps) {
  return useContext(QueryClientContext) ? <AdmittedWishList {...props} /> : null;
}

function AdmittedWishList({ host, locale, viewer, choice, compact = false }: WishListProps) {
  const session = useSession();
  const store = browserObservation(useQueryClient());
  const observed = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const canList = useOperation('library_label.list');
  const canCreate = useOperation('library_label.create');
  const canAssign = useOperation('library_label.assign');
  const canRemove = useOperation('library_label.unassign');
  if (
    !canList ||
    session.state !== 'signed-in' ||
    !session.subject ||
    !session.csrfToken ||
    observed.state !== 'signed-in' ||
    observed.observation.subject !== session.subject ||
    (viewer !== undefined && viewer !== session.subject)
  )
    return null;
  const identity = observed.observation;
  return (
    <Current
      key={JSON.stringify([identity.id, locale, choice?.subjectId, canCreate, canAssign, canRemove])}
      host={host}
      locale={locale}
      viewer={session.subject}
      csrf={session.csrfToken}
      choice={choice}
      compact={compact}
      canCreate={canCreate}
      canAssign={canAssign}
      canRemove={canRemove}
      isCurrent={() => {
        const now = store.getSnapshot();
        return now.state === 'signed-in' && now.observation === identity;
      }}
    />
  );
}

function Current(props: Parameters<typeof useWishControl>[0]) {
  const { host } = props;
  const control = useWishControl(props);
  return host === undefined ? control : host && createPortal(control, host);
}

function useWishControl({
  host,
  viewer,
  csrf,
  locale,
  choice,
  compact,
  canCreate,
  canAssign,
  canRemove,
  isCurrent,
}: Pick<WishListProps, 'host'> & {
  viewer: string;
  csrf: string;
  locale: string;
  choice: Choice | undefined;
  compact: boolean;
  canCreate: boolean;
  canAssign: boolean;
  canRemove: boolean;
  isCurrent: () => boolean;
}) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<WishRead>();
  const [name, setName] = useState<string>(() => m.library_wishlist());
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const [retry, setRetry] = useState<WishCreation>();
  const [conflict, setConflict] = useState(false);
  // Replace the dismissed control in place without moving a reader who left during the request.
  const focusHost = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (!focusHost.current || busy || (open && !current)) return;
    const origin = focusHost.current;
    focusHost.current = null;
    if (origin !== host || !origin.isConnected) return;
    const active = origin.ownerDocument.activeElement;
    if (active === origin.ownerDocument.body || active === origin.closest('[role="dialog"]'))
      origin.querySelector<HTMLElement>('input, button:enabled, a')?.focus();
  }, [host, open, current, busy]);
  useLayoutEffect(
    () => () => {
      pending.current?.abort();
      pending.current = null;
    },
    [],
  );
  async function load(create?: WishCreation) {
    if (pending.current || !isCurrent() || (create && !canCreate)) return;
    focusHost.current = host ?? null;
    const request = new AbortController();
    pending.current = request;
    setBusy(true);
    if (create) setConflict(false);
    try {
      const { wishLabelAction } = await import('./wish-actions');
      if (pending.current !== request || !isCurrent()) return;
      const data = { expectedReader: viewer, expectedCredential: csrf, ...(create ? { create } : {}) };
      const submit = (command: typeof data) =>
        wishLabelAction({ data: command, headers: { 'X-CSRF-Token': csrf }, signal: request.signal });
      let result = await submit(data);
      if (pending.current !== request || !isCurrent()) return;
      if (result.state === 'conflict') {
        setConflict(true);
        result = await submit({ expectedReader: viewer, expectedCredential: csrf });
        if (pending.current !== request || !isCurrent()) return;
      }
      setRetry(result.state === 'unavailable' ? create : undefined);
      setCurrent(result);
    } catch {
      if (pending.current === request && isCurrent()) {
        setRetry(create);
        setCurrent({ state: 'unavailable' });
      }
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }
  // A Subject trigger can show a saved wish. Match existing assignments by purpose, never by name.
  const inspectAssignment = !!choice?.panel && !!choice.assignments.length;
  useEffect(() => {
    if ((open || inspectAssignment) && !current) void load();
  }, [open, inspectAssignment, current]);
  const target = current?.state === 'ready' ? current.label : null;
  const assignment = choice?.assignments.find((row) => row.labelId === target?.id);
  const link = buttonVariants({
    variant: 'link',
    size: 'sm',
    className: 'ui-control-sm max-w-full whitespace-normal wrap-anywhere',
  });
  const resolved = target ? (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1">
      {choice && !assignment && canAssign && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="ui-control-sm"
          disabled={choice.blocked}
          onClick={() => {
            if (isCurrent()) choice.add(target);
          }}
        >
          <ListPlus aria-hidden="true" />
          {m.library_wishlist_add()}
        </Button>
      )}
      <a
        data-subject-label-target={choice?.panel ? assignment?.id : undefined}
        className={link}
        href={shelfHref(locale, { label: target.id })}
      >
        {assignment ? <ListCheck aria-hidden="true" /> : <ListTodo aria-hidden="true" />}
        {assignment ? m.library_wishlist_saved() : m.library_wishlist()}
        {target.name !== m.library_wishlist() && <bdi> · {target.name}</bdi>}
      </a>
      {choice && assignment && canRemove && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="ui-control-sm"
          disabled={choice.blocked}
          onClick={(event) => {
            if (isCurrent()) choice.remove(assignment, event.currentTarget);
          }}
        >
          {m.library_wishlist_remove()}
        </Button>
      )}
    </div>
  ) : null;
  const title = assignment ? m.library_wishlist_saved() : m.library_wishlist();
  const opener = (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className={choice?.panel ? 'h-auto min-h-11 min-w-0 w-full whitespace-normal wrap-anywhere' : 'ui-control-sm'}
      title={title}
      onClick={host ? () => setOpen(true) : undefined}
    >
      {assignment ? <ListCheck aria-hidden="true" /> : <ListTodo aria-hidden="true" />}
      <span className={compact ? 'max-md:sr-only' : undefined}>{title}</span>
    </Button>
  );
  const setup = (close?: () => void) => (
    <div data-slot="wishlist-setup" aria-busy={busy} className="min-w-0 max-w-full space-y-2 text-sm">
      {busy || !current ? (
        <span role="status">{m.library_labels_preparing()}</span>
      ) : current.state === 'ready' ? (
        canCreate ? (
          <>
            <p>{choice ? m.library_wishlist_setup_subject() : m.library_wishlist_setup()}</p>
            {conflict && <p role="alert">{m.library_wishlist_conflict()}</p>}
            <div className="flex max-w-full flex-wrap items-center gap-2">
              <Input
                className="w-48 min-w-0"
                value={name}
                maxLength={subjectLabelInputLimit}
                aria-invalid={!!subjectLabelInputIssue(name)}
                aria-label={m.library_label_name()}
                onChange={(e) => {
                  setName(e.currentTarget.value);
                  setConflict(false);
                }}
              />
              <Button
                type="button"
                className="ui-control-sm"
                size="sm"
                disabled={!!subjectLabelInputIssue(name)}
                onClick={() => void load({ key: crypto.randomUUID(), name })}
              >
                {m.library_wishlist_create()}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  focusHost.current = host ?? null;
                  if (close) close();
                  else setOpen(false);
                  setCurrent(undefined);
                }}
              >
                {m.action_cancel()}
              </Button>
            </div>
          </>
        ) : (
          <span>{m.library_wishlist_none()}</span>
        )
      ) : (
        <>
          <span role="alert">{m.library_subject_label_unavailable()}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void load(retry)}>
            {retry ? m.library_subject_label_retry_original() : m.library_label_retry_page()}
          </Button>
        </>
      )}
    </div>
  );
  const editor = choice && (
    <WishAlertEditor
      target={{ id: choice.subjectId, type: choice.subjectType }}
      viewer={viewer}
      csrf={csrf}
      locale={locale}
      isCurrent={isCurrent}
    />
  );
  if (host !== undefined)
    return (
      <>
        {resolved ?? (open ? setup() : opener)}
        {editor}
      </>
    );
  return (
    <Menu
      title={m.library_wishlist()}
      trigger={opener}
      content={(close) => {
        const control = (
          <>
            {resolved ?? setup(close)}
            {editor}
          </>
        );
        return choice?.panel ? choice.panel.render(control, assignment?.id) : control;
      }}
      onOpenChange={(visible) => {
        choice?.panel?.onOpenChange(visible);
        setOpen(visible);
      }}
      closeOnNavigation
    />
  );
}

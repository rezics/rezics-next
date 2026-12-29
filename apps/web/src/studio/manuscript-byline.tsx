import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger, DialogDescription } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Check, ChevronDown, ExternalLink, Plus } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { penNameApplicationHref } from '../account-verification/links';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { readMenuIdentity } from '../shell/account-menu-identity';
import { bylineRequests, type BylinePage } from './manuscript-byline-actions';
import { bylineCopy } from './manuscript-byline-copy';
import type { ManuscriptByline } from './manuscript-document';
import type { ManuscriptBinding } from './manuscript-editor-visit';
import {
  initialVersionNavigation,
  versionAddress,
  admitVersionAddress,
  type VersionMovement,
} from './version-navigation';

type Props = {
  binding: ManuscriptBinding;
  accountLabel: string | undefined;
  value: ManuscriptByline | null;
  current: () => boolean;
  choose: (value: ManuscriptByline | null) => void;
  disabled: boolean;
};

export function ManuscriptBylinePicker({ binding, accountLabel, value, current, choose, disabled }: Props) {
  const { viewer, locale, csrfToken } = binding;
  const copy = bylineCopy[locale];
  const [defaultName, setDefaultName] = useState('');
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [pending, setPending] = useState<{ name: string; idempotencyKey: string } | null>(null);
  const [page, setPage] = useState<BylinePage | null>(null);
  const [nav, setNav] = useState(initialVersionNavigation);
  const [status, setStatus] = useState<'ready' | 'reading' | 'failed' | 'saving'>('ready');
  const request = useRef<AbortController | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const account = accountLabel || defaultName || copy.account;
  const busy = status === 'saving';
  useEffect(() => {
    if (accountLabel) return;
    let live = true;
    void readMenuIdentity()
      .then((identity) => {
        if (live && current() && identity?.id === viewer.accountId)
          setDefaultName(identity.name || (identity.handle ? '@' + identity.handle : ''));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [accountLabel, current, viewer.accountId]);
  useEffect(() => () => request.current?.abort(), []);

  function close() {
    request.current?.abort();
    setOpen(false);
    setPage(null);
    setNav(initialVersionNavigation());
  }
  function useName(next: ManuscriptByline | null) {
    if (!current() || disabled) return;
    if (next?.claimId !== value?.claimId || next?.label !== value?.label) choose(next);
    close();
  }

  async function browse(movement: VersionMovement | 'retry') {
    const address = versionAddress(nav, movement, page?.next ?? null);
    if (!address || !current()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStatus('reading');
    setNav({ ...nav, staged: address });
    const result = await bylineRequests
      .send({ expectedViewer: viewer, locale, cursor: address.cursor }, controller.signal, csrfToken)
      .catch(() => null);
    if (controller.signal.aborted || !current()) return;
    if (!result) return setStatus('failed');
    setPage(result);
    setNav(admitVersionAddress(nav, address));
    setStatus('ready');
    if (list.current) {
      list.current.scrollTop = 0;
      if (movement !== 'first') list.current.focus();
    }
  }
  async function create() {
    if (!current() || busy || !name.trim() || [...name.trim()].length > 80) return;
    const attempt = pending ?? { name: name.trim(), idempotencyKey: crypto.randomUUID() };
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setStatus('saving');
    setPending(attempt);
    const result = await bylineRequests
      .send({ expectedViewer: viewer, locale, ...attempt }, controller.signal, csrfToken)
      .catch(() => null);
    if (controller.signal.aborted || !current()) return;
    setStatus('ready');
    const created = result?.names[0];
    if (!created) return;
    setPending(null);
    setName('');
    useName(created);
  }
  function row(option: ManuscriptByline | null, pinned = false) {
    const selected = option?.claimId === value?.claimId;
    return (
      <div key={option?.claimId ?? 'default'} className="flex min-w-0 items-center gap-2">
        <Button
          type="button"
          variant="ghost"
          disabled={pinned}
          aria-pressed={selected}
          className="ui-control h-auto min-w-0 flex-1 justify-start whitespace-normal text-start"
          onClick={() => useName(option)}
        >
          <Check aria-hidden className={selected ? '' : 'invisible'} />
          <bdi className="wrap-anywhere">{option?.label ?? account}</bdi>
          {!option && account !== copy.account && <span className="text-muted-foreground">{copy.account}</span>}
        </Button>
        {option && <ResourceIdentifier label={option.label} value={option.subjectId} locale={locale} />}
      </div>
    );
  }
  const navigate = (movement: VersionMovement | 'retry', label: string) => (
    <Button
      type="button"
      variant="outline"
      className="ui-control"
      disabled={status === 'reading'}
      onClick={() => void browse(movement)}
    >
      {label}
    </Button>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        if (!next) return close();
        setOpen(true);
        setCreating(Boolean(pending));
        if (!pending) void browse('first');
      }}
    >
      <div data-slot="manuscript-byline" className="flex min-w-0 flex-wrap items-center gap-1">
        <DialogTrigger
          disabled={disabled}
          render={
            <Button
              type="button"
              variant="ghost"
              className="ui-control -ms-2 h-auto max-w-full justify-start whitespace-normal text-start"
            />
          }
        >
          <span className="shrink-0 text-muted-foreground">{copy.byline}</span>
          <bdi className="wrap-anywhere">{value?.label ?? account}</bdi>
          <ChevronDown aria-hidden />
        </DialogTrigger>
        {value && <ResourceIdentifier label={value.label} value={value.subjectId} locale={locale} />}
      </div>
      <DialogContent className="max-h-[90dvh] gap-2 sm:gap-3 overflow-y-auto sm:max-w-lg" showCloseButton={!busy}>
        <DialogTitle className="pe-9 leading-snug">{creating ? copy.create : copy.change}</DialogTitle>
        <DialogDescription>{creating ? copy.private : copy.help}</DialogDescription>
        {creating ? (
          <>
            <label htmlFor={id}>{copy.name}</label>
            <Input
              id={id}
              aria-invalid={[...name.trim()].length > 80}
              autoFocus
              value={name}
              disabled={busy}
              maxLength={160}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.stopPropagation();
                  void create();
                }
              }}
              onChange={(event) => {
                setName(event.target.value);
                setPending(null);
              }}
            />
            {[...name.trim()].length > 80 && (
              <p role="alert" className="studio-help">
                {[...name.trim()].length.toLocaleString(locale)} / 80
              </p>
            )}
            {pending && !busy && <p role="alert">{copy.uncertain}</p>}
            <div className="studio-action-row">
              <Button
                type="button"
                className="ui-control"
                disabled={busy || !name.trim() || [...name.trim()].length > 80}
                onClick={() => void create()}
              >
                {busy
                  ? m.studio_workspace_saving({}, { locale })
                  : pending
                    ? m.studio_workspace_retry({}, { locale })
                    : copy.submit}
              </Button>
              <Button
                type="button"
                className="ui-control"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setCreating(false);
                  void browse('first');
                }}
              >
                {copy.back}
              </Button>
            </div>
          </>
        ) : (
          <>
            {row(null)}
            {value && page && !page.names.some((entry) => entry.claimId === value.claimId) && row(value, true)}
            <div
              ref={list}
              tabIndex={-1}
              className="max-h-[30dvh] sm:max-h-[36dvh] min-h-0 overflow-y-auto border-y py-1"
              aria-busy={status === 'reading'}
            >
              {page?.names.map((option) => row(option))}
              {status === 'ready' && !page?.names.length && <p className="studio-help py-2">{copy.empty}</p>}
              {status === 'reading' && <p role="status">{m.studio_workspace_loading({}, { locale })}</p>}
            </div>
            {status === 'failed' && <p role="alert">{copy.failed}</p>}
            <div className="studio-action-row empty:hidden">
              {status === 'failed' && navigate('retry', m.studio_books_retry({}, { locale }))}
              {nav.cursor !== null &&
                nav.predecessors[nav.predecessors.length - 1] !== null &&
                navigate('first', copy.first)}
              {nav.predecessors.length > 0 && navigate('previous', copy.previous)}
              {page?.next && navigate('next', copy.next)}
            </div>
            <div className="studio-action-row">
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={() => {
                  request.current?.abort();
                  setStatus('ready');
                  setCreating(true);
                }}
              >
                <Plus aria-hidden />
                {copy.create}
              </Button>
              <a
                href={penNameApplicationHref(viewer.accountId)}
                className="studio-skip min-h-11 gap-1"
                target="_blank"
                rel="noopener noreferrer"
              >
                {copy.request}
                <ExternalLink className="size-4" aria-hidden />
              </a>
            </div>
            <p className="studio-help">{copy.pending}</p>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

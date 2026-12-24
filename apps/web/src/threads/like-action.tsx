import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { QueryClientContext } from '@tanstack/react-query';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { CircleHelp, Globe, HeartIcon, LoaderCircle, LockKeyhole, RefreshCw } from 'lucide-react';
import {
  type ReactNode,
  useContext,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { audienceLabel, useLikeDefault, type RecordAudience } from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import { observeReactionSession } from './reaction-session';
import { readLikes, writeLike, type LikePage, type LikeTarget } from './likes';

type Props = {
  target: LikeTarget;
  record?: { audience: RecordAudience; title: string };
  count?: number;
  current?: () => boolean;
  onChange?: () => void;
  collectionPanel?: (row: ReactNode, onOpenChange: (open: boolean) => void, editing: boolean) => ReactNode;
};

export function LikeAction(props: Props) {
  const client = useContext(QueryClientContext);
  const source = useMemo(() => observeReactionSession(client), [client]);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const session = source.read();
  if (!source.healthy() || session?.state !== 'signed-in' || !session.subject || !session.csrfToken) return null;
  return (
    <LikeControl
      {...props}
      key={JSON.stringify([revision, session.subject, props.target.kind, props.target.id])}
      subject={session.subject}
      csrfToken={session.csrfToken}
      current={() => source.snapshot() === revision && (props.current?.() ?? true)}
    />
  );
}

function readAudience(page: LikePage, target: LikeTarget) {
  const row = page.entries[0];
  if (
    page.entries.length > 1 ||
    page.nextCursor ||
    (row &&
      (row.targetId !== target.id ||
        row.targetKind !== target.kind ||
        (row.audience !== 'private' && row.audience !== 'public')))
  )
    throw new Error('Unexpected Like record');
  return row?.audience ?? null;
}

function LikeControl({
  target,
  subject,
  csrfToken,
  current,
  onChange,
  record,
  count,
  collectionPanel,
}: Props & { subject: string; csrfToken: string; current: () => boolean }) {
  const managedAudience = record?.audience;
  const trigger = useRef<HTMLButtonElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const button = trigger.current;
    if (collectionPanel || managedAudience || !button) return;
    // Long discussions should only request owner records near the viewport.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '240px' },
    );
    observer.observe(button);
    return () => observer.disconnect();
  }, [collectionPanel, managedAudience]);
  const [editing, setEditing] = useState(false);
  const finishEditing = () => {
    setEditing(false);
    const button = trigger.current;
    if (
      button &&
      (button.ownerDocument.activeElement === button.ownerDocument.body ||
        button.parentElement?.contains(button.ownerDocument.activeElement))
    )
      button.focus();
  };
  const [saved, setSaved] = useState<RecordAudience | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<'read' | 'uncertain' | 'mismatch'>();
  const [reload, setReload] = useState(0);
  const writing = useRef(false);
  const pending = useRef<{ audience: RecordAudience | null; key: string } | null>(null);
  const preference = useLikeDefault();
  const audience = saved === null ? preference : saved;
  const ready = !!audience && !busy;
  const disabled = editing || (managedAudience ? busy : !ready);
  function edit() {
    if (busy || !current() || (!managedAudience && !ready)) return;
    if (managedAudience) {
      setSaved(undefined);
      setFailure(undefined);
    }
    setEditing(true);
  }
  const secondary = useSecondaryAction(edit, disabled);
  const shouldRead = managedAudience ? editing : visible;
  const recovered = useEffectEvent(() => onChange?.());
  useEffect(() => {
    if (!shouldRead || writing.current) return;
    const controller = new AbortController();
    setSaved(undefined);
    setFailure(undefined);
    async function load() {
      try {
        const page = await readLikes({ data: { subject, targetId: target.id }, signal: controller.signal });
        if (controller.signal.aborted) return;
        const actual = readAudience(page, target);
        setSaved(actual);
        if (pending.current?.audience === actual) {
          pending.current = null;
          recovered();
        }
      } catch {
        if (!controller.signal.aborted) setFailure(pending.current ? 'uncertain' : 'read');
      }
    }
    void load();
    return () => controller.abort();
  }, [shouldRead, subject, target.id, target.kind, reload]);

  async function change(audience: RecordAudience | null) {
    if (writing.current || !current() || saved === undefined || saved === audience) return;
    writing.current = true;
    setBusy(true);
    setFailure(undefined);
    const intent = pending.current?.audience === audience ? pending.current : { audience, key: crypto.randomUUID() };
    pending.current = intent;
    try {
      const ok = await writeLike({ data: { subject, target, ...intent }, headers: { 'X-CSRF-Token': csrfToken } });
      if (!ok || !current()) throw new Error('Like not confirmed');
      const page = await readLikes({ data: { subject, targetId: target.id } });
      if (!current()) return;
      const actual = readAudience(page, target);
      pending.current = null;
      setSaved(actual);
      if (actual === audience) finishEditing();
      setFailure(actual !== audience ? 'mismatch' : undefined);
      onChange?.();
    } catch {
      if (current()) {
        // A lost acknowledgement can still have changed the audience. Require a fresh read before editing.
        setSaved(undefined);
        if (!managedAudience) finishEditing();
        setFailure('uncertain');
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const recovery =
    failure === 'mismatch' ? (
      <p role="alert">{m.reaction_unavailable()}</p>
    ) : failure ? (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p role="alert">{failure === 'uncertain' ? m.like_unconfirmed() : m.subject_reaction_recovery_failure()}</p>
        <Button
          type="button"
          variant="outline"
          ref={(button) => {
            if (button && document.activeElement === document.body) button.focus();
          }}
          onClick={() => {
            if (!editing) trigger.current?.focus();
            setReload((n) => n + 1);
          }}
        >
          {m.library_progress_index_refresh()}
        </Button>
      </div>
    ) : null;
  const editor =
    saved !== undefined ? (
      <LikeEditor
        key={saved ?? 'new'}
        saved={saved}
        busy={busy}
        change={change}
        preference={audience ?? 'private'}
        cancel={finishEditing}
      />
    ) : !failure ? (
      <span role="status">{m.candidate_loading()}</span>
    ) : null;
  const display = managedAudience ?? audience;
  const note = display === 'public' ? m.like_public_note() : m.like_private_note();
  const description = saved && !record ? m.like_remove() : note;
  const label =
    saved || (collectionPanel && !display)
      ? m.library_dynamic_liked()
      : collectionPanel
        ? m.like_add_to_liked()
        : m.reaction_like();
  // A passive read must neither take focus nor announce an alert for every post.
  const retryRead = failure === 'read' && !collectionPanel && !managedAudience;
  const retryLabel = `${m.library_progress_index_refresh()} · ${m.reaction_like()}`;
  const hint = retryRead ? m.subject_reaction_recovery_failure() : display ? description : undefined;
  const control = (
    <Button
      type="button"
      variant={managedAudience ? 'outline' : 'ghost'}
      ref={trigger}
      {...secondary}
      aria-keyshortcuts={disabled ? undefined : 'Shift+F10'}
      className={
        collectionPanel
          ? 'h-auto min-h-11 w-full min-w-0 gap-3 rounded-md px-1 text-start text-base whitespace-normal'
          : 'ui-control-sm h-auto min-h-11 max-w-full flex-wrap gap-1.5 whitespace-normal'
      }
      aria-pressed={managedAudience || saved === undefined ? undefined : !!saved}
      aria-busy={busy || (!display && !failure) || undefined}
      aria-disabled={!retryRead && disabled}
      aria-description={hint}
      title={hint}
      onClick={() => {
        if (editing) return;
        if (retryRead) setReload((n) => n + 1);
        else if (managedAudience) edit();
        else if (ready) void change(saved ? null : audience);
      }}
    >
      {!managedAudience && (
        <>
          {busy || (!display && !failure) ? (
            <LoaderCircle aria-hidden className="animate-spin" />
          ) : retryRead ? (
            <RefreshCw aria-hidden />
          ) : failure && saved === undefined ? (
            <CircleHelp aria-hidden />
          ) : (
            <HeartIcon aria-hidden className={saved ? 'fill-current text-red-600 dark:text-red-400' : undefined} />
          )}
          <span className={collectionPanel ? 'min-w-0 flex-1 wrap-anywhere' : undefined}>
            {retryRead ? retryLabel : label}
          </span>
          {count !== undefined && <span>{count}</span>}
        </>
      )}
      {display && (
        <span className="flex items-center gap-1 text-sm font-normal">
          {display === 'private' ? <LockKeyhole aria-hidden /> : <Globe aria-hidden />}
          {audienceLabel(display)}
        </span>
      )}
    </Button>
  );

  // The owner survives dismissal of the collection chooser, including an unconfirmed write.
  if (collectionPanel)
    return collectionPanel(
      <div
        data-subject-like
        className="grid min-w-0 gap-2 text-sm [&_button:not([role=radio])]:min-h-11"
        onKeyDown={(event) => {
          if (editing && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!busy) finishEditing();
          }
        }}
      >
        {control}
        {editing && editor}
        {!editing && audience === 'public' && !saved && <p className="text-muted-foreground">{note}</p>}
        {recovery}
      </div>,
      (next) => {
        setEditing(false);
        if (next && !writing.current) {
          setSaved(undefined);
          setFailure(undefined);
        }
        setVisible(next);
      },
      editing,
    );
  return (
    <>
      {control}
      {!editing && !retryRead && recovery}
      <Dialog
        open={editing}
        onOpenChange={(next) => {
          if (!next && !busy) setEditing(false);
        }}
      >
        <DialogContent finalFocus={trigger} className="max-h-[90dvh] overflow-y-auto" showCloseButton={!busy}>
          <DialogTitle className="pe-8 wrap-anywhere">{m.library_manage_likes()}</DialogTitle>
          {record && (
            <p dir="auto" className="wrap-anywhere">
              {record.title}
            </p>
          )}
          {editor}
          {editing && recovery}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LikeEditor({
  saved,
  busy,
  change,
  preference,
  cancel,
}: {
  saved: RecordAudience | null;
  busy: boolean;
  cancel: () => void;
  preference: RecordAudience;
  change: (audience: RecordAudience | null) => Promise<void>;
}) {
  const [value, setChoice] = useState<RecordAudience>(saved ?? preference);
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      group.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    <>
      <RadioGroup
        ref={group}
        className="gap-1"
        aria-label={m.library_record_visibility()}
        value={value}
        disabled={busy}
        onValueChange={(next) => {
          if (next === 'private' || next === 'public') setChoice(next);
        }}
      >
        {(['private', 'public'] as const).map((option) => (
          <label key={option} className="flex cursor-pointer items-start gap-3 py-1">
            <RadioGroupItem value={option} className="mt-0.5" />
            <span className="grid gap-1">
              <span className="font-medium">{audienceLabel(option)}</span>
              <span className="text-muted-foreground">
                {option === 'private' ? m.like_private_note() : m.like_public_note()}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || value === saved} onClick={() => void change(value)}>
          {saved ? m.library_subject_save() : m.reaction_like()}
        </Button>
        <Button type="button" variant="ghost" disabled={busy} onClick={cancel}>
          {m.action_cancel()}
        </Button>
      </div>
      {saved && (
        <div className="border-t pt-2">
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void change(null)}>
            {m.like_remove()}
          </Button>
        </div>
      )}
    </>
  );
}

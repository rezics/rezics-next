import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { QueryClientContext } from '@tanstack/react-query';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { CircleHelp, Globe, HeartIcon, LoaderCircle, LockKeyhole, ChevronRight } from 'lucide-react';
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
  inline?: boolean;
  record?: { audience: RecordAudience; title: string; visual?: ReactNode };
  savePanel?: {
    open: boolean;
    render: (row?: ReactNode, editing?: boolean) => ReactNode;
  };
  current?: () => boolean;
  onChange?: () => void;
  collectionPanel?: (row: ReactNode, onOpenChange: (open: boolean) => void) => ReactNode;
};

export function LikeAction(props: Props) {
  const client = useContext(QueryClientContext);
  const source = useMemo(() => observeReactionSession(client), [client]);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const session = source.read();
  if (!source.healthy() || session?.state !== 'signed-in' || !session.subject || !session.csrfToken)
    return props.savePanel?.render() ?? null;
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
  inline,
  savePanel,
  collectionPanel,
}: Props & { subject: string; csrfToken: string; current: () => boolean }) {
  const managedAudience = record?.audience;
  const trigger = useRef<HTMLButtonElement>(null);
  const visibilityTrigger = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<HTMLButtonElement | null>(null);
  const [visible, setVisible] = useState(false);
  const [editing, setEditing] = useState(false);
  const finishEditing = () => {
    setEditing(false);
    const button = returnTo.current ?? trigger.current;
    if (
      button &&
      (button.ownerDocument.activeElement === button.ownerDocument.body ||
        (button.closest('[data-subject-like]') ?? button.parentElement)?.contains(button.ownerDocument.activeElement))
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
  function edit(opener = trigger.current) {
    if (busy || !current() || (!managedAudience && !ready)) return;
    returnTo.current = opener;
    if (managedAudience) {
      setSaved(undefined);
      setFailure(undefined);
    }
    setEditing(true);
  }
  const secondary = useSecondaryAction(() => edit(), disabled);
  const shouldRead = inline || (savePanel ? savePanel.open : managedAudience ? editing : visible);
  useEffect(() => {
    if (savePanel && !savePanel.open) {
      setEditing(false);
      if (!writing.current) {
        setSaved(undefined);
        setFailure(undefined);
      }
    }
  }, [savePanel?.open]);
  const recovered = useEffectEvent(() => onChange?.());
  const stillCurrent = useEffectEvent(current);
  useEffect(() => {
    if (!shouldRead || writing.current || !stillCurrent()) return;
    const controller = new AbortController();
    setSaved(undefined);
    setFailure(undefined);
    async function load() {
      try {
        const page = await readLikes({ data: { subject, targetId: target.id }, signal: controller.signal });
        if (controller.signal.aborted || !stillCurrent()) return;
        const actual = readAudience(page, target);
        // A management row may disappear or change on another device. Never offer to recreate it with a default.
        if (managedAudience && actual !== managedAudience) {
          pending.current = null;
          setEditing(false);
          recovered();
          return;
        }
        setSaved(actual);
        if (pending.current?.audience === actual) {
          pending.current = null;
          recovered();
        }
      } catch {
        if (!controller.signal.aborted && stillCurrent()) setFailure(pending.current ? 'uncertain' : 'read');
      }
    }
    void load();
    return () => controller.abort();
  }, [shouldRead, subject, target.id, target.kind, managedAudience, reload]);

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
  const hint = display ? (saved && collectionPanel ? m.like_remove() : note) : undefined;
  const visibility = display && (
    <span className={savePanel ? 'inline-flex items-center gap-1' : 'flex items-center gap-1 text-sm font-normal'}>
      {display === 'private' ? <LockKeyhole aria-hidden /> : <Globe aria-hidden />}
      {audienceLabel(display)}
    </span>
  );
  const label = inline ? m.reaction_like() : saved || !display ? m.library_dynamic_liked() : m.like_add_to_liked();
  const control = (
    <Button
      type="button"
      variant={managedAudience ? 'outline' : 'ghost'}
      ref={trigger}
      {...secondary}
      aria-keyshortcuts={disabled ? undefined : 'Shift+F10'}
      className={
        inline
          ? 'ui-control h-auto min-h-10 min-w-0 max-w-full gap-1.5 rounded-full bg-muted px-3 whitespace-normal'
          : !managedAudience
            ? 'h-auto min-h-11 w-full min-w-0 gap-3 rounded-md px-1 text-start text-base whitespace-normal'
            : 'ui-control-sm h-auto min-h-11 max-w-full flex-wrap gap-1.5 whitespace-normal'
      }
      aria-haspopup={inline ? 'dialog' : undefined}
      aria-pressed={(!inline && !collectionPanel) || saved === undefined ? undefined : !!saved}
      aria-expanded={savePanel ? editing : undefined}
      aria-busy={busy || (!display && !failure) || undefined}
      aria-disabled={disabled}
      aria-description={record ? record.title + ' · ' + hint : hint}
      title={hint}
      onClick={() => {
        if (editing) return;
        if (managedAudience || savePanel || inline) edit();
        else if (ready) void change(saved ? null : audience);
      }}
    >
      {!managedAudience && (
        <>
          {busy || (!display && !failure) ? (
            <LoaderCircle aria-hidden className="animate-spin" />
          ) : failure && saved === undefined ? (
            <CircleHelp aria-hidden />
          ) : (
            <HeartIcon aria-hidden className={saved ? 'fill-current text-red-600 dark:text-red-400' : undefined} />
          )}
          <span className={savePanel ? 'min-w-0 flex-1 text-sm wrap-anywhere' : 'min-w-0 flex-1 wrap-anywhere'}>
            {label}
            {savePanel && !editing && display && (
              <span className="flex flex-wrap items-center gap-x-1.5 text-xs font-normal text-muted-foreground">
                {m.like_visibility()}
                {visibility}
              </span>
            )}
          </span>
        </>
      )}
      {!collectionPanel && !savePanel && !inline && visibility}
      {savePanel && !editing && ready && <ChevronRight aria-hidden className="rtl:rotate-180" />}
    </Button>
  );

  // The owner survives dismissal of the collection chooser, including an unconfirmed write.
  const dialog = (
    <Dialog
      open={editing}
      onOpenChange={(next) => {
        if (!next && !busy) setEditing(false);
      }}
    >
      <DialogContent
        finalFocus={() => returnTo.current ?? visibilityTrigger.current ?? trigger.current ?? false}
        className="max-h-[90dvh] overflow-y-auto"
        showCloseButton={!busy}
      >
        <DialogTitle className="pe-8 wrap-anywhere">{m.library_manage_likes()}</DialogTitle>
        {record && (
          <div className="flex items-center gap-3">
            {record.visual}
            <p dir="auto" className="min-w-0 font-medium wrap-anywhere">
              {record.title}
            </p>
          </div>
        )}
        {editor}
        {editing && recovery}
      </DialogContent>
    </Dialog>
  );
  if (collectionPanel || savePanel) {
    const row = (
      <div
        data-subject-like={collectionPanel ? true : undefined}
        className="grid min-w-0 gap-2 text-sm [&_button:not([role=radio])]:min-h-11"
        onKeyDown={(event) => {
          if (savePanel && editing && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!busy) finishEditing();
          }
        }}
      >
        {collectionPanel ? (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
            {control}
            {display && (
              <Button
                type="button"
                ref={visibilityTrigger}
                variant="outline"
                className="ui-control h-auto max-w-40 gap-1 px-3 whitespace-normal wrap-anywhere"
                aria-label={m.library_manage_likes() + ' · ' + audienceLabel(display)}
                aria-haspopup="dialog"
                aria-expanded={editing}
                aria-disabled={busy}
                onClick={() => edit(visibilityTrigger.current)}
              >
                {visibility}
                <ChevronRight aria-hidden className="rtl:rotate-180" />
              </Button>
            )}
          </div>
        ) : (
          control
        )}
        {collectionPanel ? dialog : editing && editor}
        {collectionPanel && audience === 'public' && !saved && <p className="text-muted-foreground">{note}</p>}
        {(!collectionPanel || !editing) && recovery}
      </div>
    );
    if (savePanel) return savePanel.render(row, editing);
    return collectionPanel?.(row, (next) => {
      setEditing(false);
      if (next && !writing.current) {
        setSaved(undefined);
        setFailure(undefined);
      }
      setVisible(next);
    });
  }
  return (
    <>
      {control}
      {dialog}
      {inline && !editing && recovery}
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

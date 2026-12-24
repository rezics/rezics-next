import { useSecondaryAction } from '@rezics/ui/secondary-action';
import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { QueryClientContext } from '@tanstack/react-query';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { ChevronDown, Globe, HeartIcon, LockKeyhole } from 'lucide-react';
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
import { audienceLabel, useRecordDefault, type RecordAudience } from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import { observeReactionSession } from './reaction-session';
import { readLikes, writeLike, type LikePage, type LikeTarget } from './likes';

type Props = {
  target: LikeTarget;
  selected?: boolean;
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
    <LikePopover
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

function LikePopover({
  target,
  subject,
  csrfToken,
  current,
  onChange,
  selected,
  count,
  collectionPanel,
}: Props & { subject: string; csrfToken: string; current: () => boolean }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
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
  const active = saved === undefined ? selected : saved !== null;
  const label = active ? m.library_dynamic_liked() : m.reaction_like();
  const preference = useRecordDefault('like');
  function toggle(next: boolean) {
    if (writing.current || !current()) return;
    if (next) {
      setSaved(undefined);
      setFailure(undefined);
    }
    setOpen(next);
  }
  const secondary = useSecondaryAction(
    () => {
      if (!current() || writing.current) return;
      if (collectionPanel) {
        if (saved !== undefined) setEditing(true);
      } else if (!open) toggle(true);
    },
    busy || (!!collectionPanel && saved === undefined),
  );
  const recovered = useEffectEvent(() => onChange?.());
  useEffect(() => {
    if (!open || writing.current) return;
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
  }, [open, subject, target.id, target.kind, reload]);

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
      if (!collectionPanel) setOpen(actual !== audience);
      else if (actual === audience) finishEditing();
      setFailure(actual !== audience ? 'mismatch' : undefined);
      onChange?.();
    } catch {
      if (current()) {
        // A lost acknowledgement can still have changed the audience. Require a fresh read before editing.
        setSaved(undefined);
        setFailure('uncertain');
      }
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  const cancel = collectionPanel ? finishEditing : () => setOpen(false);
  const editor = (
    <>
      {saved !== undefined ? (
        <LikeEditor
          key={saved ?? 'new'}
          saved={saved}
          busy={busy}
          change={change}
          preference={preference}
          cancel={cancel}
        />
      ) : failure ? (
        <>
          <p role="alert">{failure === 'uncertain' ? m.like_unconfirmed() : m.subject_reaction_recovery_failure()}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              ref={(button) => {
                if (button && document.activeElement === document.body) button.focus();
              }}
              onClick={() => {
                setEditing(false);
                trigger.current?.focus();
                setReload((n) => n + 1);
              }}
            >
              {m.library_progress_index_refresh()}
            </Button>
            {!collectionPanel && (
              <Button type="button" variant="ghost" onClick={cancel}>
                {m.action_cancel()}
              </Button>
            )}
          </div>
        </>
      ) : (
        <span role="status">{m.candidate_loading()}</span>
      )}
      {failure === 'mismatch' && <p role="alert">{m.reaction_unavailable()}</p>}
    </>
  );

  // Keep pending writes and their recovery key alive while the outer menu is dismissed.
  if (collectionPanel) {
    const expanded = editing && saved !== undefined;
    return collectionPanel(
      <div
        data-subject-like
        className="grid min-w-0 gap-2 text-sm [&_button:not([role=radio])]:min-h-11"
        onKeyDown={(event) => {
          if (expanded && event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            if (!busy) finishEditing();
          }
        }}
      >
        <Button
          type="button"
          variant="ghost"
          ref={trigger}
          {...secondary}
          aria-keyshortcuts="Shift+F10"
          className="h-auto min-h-11 w-full min-w-0 gap-3 rounded-md px-1 text-start text-base whitespace-normal"
          aria-expanded={expanded}
          aria-busy={busy || undefined}
          aria-disabled={busy || saved === undefined}
          onClick={() => {
            if (!busy && saved !== undefined) setEditing(!editing);
          }}
        >
          <HeartIcon aria-hidden className={saved ? 'size-5 fill-current text-red-600 dark:text-red-400' : 'size-5'} />
          <span className="min-w-0 flex-1 wrap-anywhere">{label}</span>
          {saved && (
            <span className="flex items-center gap-1.5 text-sm font-normal text-muted-foreground">
              {saved === 'private' ? <LockKeyhole aria-hidden /> : <Globe aria-hidden />}
              {audienceLabel(saved)}
            </span>
          )}
          {saved !== undefined && <ChevronDown aria-hidden className={expanded ? 'rotate-180' : undefined} />}
        </Button>
        {(expanded || saved === undefined) && editor}
        {!expanded && failure === 'mismatch' && <p role="alert">{m.reaction_unavailable()}</p>}
      </div>,
      (next) => {
        setEditing(false);
        if (next && !writing.current) {
          setSaved(undefined);
          setFailure(undefined);
        }
        setOpen(next);
      },
      expanded,
    );
  }

  return (
    <Popover open={open} onOpenChange={toggle}>
      <PopoverTrigger
        {...secondary}
        aria-keyshortcuts="Shift+F10"
        render={<Button type="button" className="ui-control-sm" size="sm" variant="ghost" />}
      >
        <HeartIcon aria-hidden="true" className={active ? 'fill-current' : undefined} />
        {label}
        {count !== undefined && <span>{count}</span>}
      </PopoverTrigger>
      {open && (
        <PopoverContent
          align="start"
          className="max-w-[calc(100vw-2rem)] max-h-[var(--available-height)] gap-3 overflow-y-auto wrap-anywhere"
        >
          <PopoverTitle>
            {label}
            {saved && <> · {audienceLabel(saved)}</>}
          </PopoverTitle>
          {editor}
        </PopoverContent>
      )}
    </Popover>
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
  return (
    <>
      <RadioGroup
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

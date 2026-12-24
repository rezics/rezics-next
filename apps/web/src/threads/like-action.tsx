import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { QueryClientContext } from '@tanstack/react-query';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { HeartIcon } from 'lucide-react';
import { useContext, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { audienceLabel, useRecordDefault, type RecordAudience } from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import { observeReactionSession } from './reaction-session';
import { readLikes, writeLike, type LikeTarget } from './likes';

type Props = {
  target: LikeTarget;
  selected?: boolean;
  count?: number;
  current?: () => boolean;
  onChange?: () => void;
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

function LikePopover({
  target,
  subject,
  csrfToken,
  current,
  onChange,
  selected,
  count,
}: Props & { subject: string; csrfToken: string; current: () => boolean }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<RecordAudience | null | undefined>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<'read' | 'uncertain' | 'mismatch'>();
  const [reload, setReload] = useState(0);
  const pending = useRef<{ audience: RecordAudience | null; key: string } | null>(null);
  const active = saved === undefined ? selected : saved !== null;
  const label = active ? m.library_dynamic_liked() : m.reaction_like();
  const recovered = useEffectEvent(() => onChange?.());
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setSaved(undefined);
    setFailure(undefined);
    async function load() {
      try {
        const page = await readLikes({ data: { subject, targetId: target.id }, signal: controller.signal });
        if (controller.signal.aborted) return;
        const actual = page.entries[0]?.audience ?? null;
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
  }, [open, subject, target.id, reload]);

  async function change(audience: RecordAudience | null) {
    if (busy || !current()) return;
    setBusy(true);
    setFailure(undefined);
    const intent = pending.current?.audience === audience ? pending.current : { audience, key: crypto.randomUUID() };
    pending.current = intent;
    try {
      const ok = await writeLike({ data: { subject, target, ...intent }, headers: { 'X-CSRF-Token': csrfToken } });
      if (!ok || !current()) throw new Error('Like not confirmed');
      const page = await readLikes({ data: { subject, targetId: target.id } });
      if (!current()) return;
      pending.current = null;
      const actual = page.entries[0]?.audience ?? null;
      setSaved(actual);
      setOpen(actual !== audience);
      setFailure(actual !== audience ? 'mismatch' : undefined);
      onChange?.();
    } catch {
      if (current()) {
        // A lost acknowledgement can still have changed the audience. Require a fresh read before editing.
        setSaved(undefined);
        setFailure('uncertain');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (busy || !current()) return;
        if (next) {
          setSaved(undefined);
          setFailure(undefined);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger render={<Button type="button" className="ui-control-sm" size="sm" variant="ghost" />}>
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
          {saved !== undefined ? (
            <LikeEditor key={saved ?? 'new'} saved={saved} busy={busy} change={change} cancel={() => setOpen(false)} />
          ) : failure ? (
            <>
              <p role="alert">
                {failure === 'uncertain' ? m.like_unconfirmed() : m.subject_reaction_recovery_failure()}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  ref={(button) => {
                    if (button && document.activeElement === document.body) button.focus();
                  }}
                  onClick={() => setReload((n) => n + 1)}
                >
                  {m.library_progress_index_refresh()}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
                  {m.action_cancel()}
                </Button>
              </div>
            </>
          ) : (
            <span role="status">{m.candidate_loading()}</span>
          )}
          {failure === 'mismatch' && <p role="alert">{m.reaction_unavailable()}</p>}
        </PopoverContent>
      )}
    </Popover>
  );
}

function LikeEditor({
  saved,
  busy,
  change,
  cancel,
}: {
  saved: RecordAudience | null;
  busy: boolean;
  cancel: () => void;
  change: (audience: RecordAudience | null) => Promise<void>;
}) {
  const preference = useRecordDefault('like');
  const [choice, setChoice] = useState<RecordAudience>();
  const value = choice ?? saved ?? preference;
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

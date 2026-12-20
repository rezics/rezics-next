import { Button } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { QueryClientContext } from '@tanstack/react-query';
import { HeartIcon } from 'lucide-react';
import { useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { RecordAudienceField, useRecordDefault, type RecordAudience } from '../library/record-audience';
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
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const pending = useRef<{ audience: RecordAudience | null; key: string } | null>(null);
  const active = saved === undefined ? selected : saved !== null;
  const label = active ? m.library_dynamic_liked() : m.reaction_like();
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setSaved(undefined);
    setFailed(false);
    void readLikes({ data: { subject, targetId: target.id }, signal: controller.signal }).then(
      (page) => {
        if (!controller.signal.aborted) setSaved(page.entries[0]?.audience ?? null);
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [open, subject, target.id, reload]);

  async function change(audience: RecordAudience | null) {
    if (busy || !current()) return;
    setBusy(true);
    setFailed(false);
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
      setFailed(actual !== audience);
      onChange?.();
    } catch {
      if (current()) {
        // A lost acknowledgement can still have changed the audience. Require a fresh read before editing.
        setSaved(undefined);
        setFailed(true);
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
        if (next) setSaved(undefined);
        setOpen(next);
      }}
    >
      <PopoverTrigger render={<Button type="button" className="ui-control-sm" size="sm" variant="ghost" />}>
        <HeartIcon aria-hidden="true" className={active ? 'fill-current' : undefined} />
        {label}
        {count !== undefined && <span>{count}</span>}
      </PopoverTrigger>
      {open && (
        <PopoverContent align="start" className="max-w-[calc(100vw-2rem)] gap-3 wrap-anywhere">
          <PopoverTitle>{label}</PopoverTitle>
          {saved !== undefined ? (
            <LikeEditor key={saved ?? 'new'} saved={saved} busy={busy} change={change} />
          ) : failed ? (
            <Button type="button" variant="outline" onClick={() => setReload((n) => n + 1)}>
              {m.editorial_retry()}
            </Button>
          ) : (
            <span role="status">{m.candidate_loading()}</span>
          )}
          {failed && <p role="alert">{m.reaction_unavailable()}</p>}
        </PopoverContent>
      )}
    </Popover>
  );
}

function LikeEditor({
  saved,
  busy,
  change,
}: {
  saved: RecordAudience | null;
  busy: boolean;
  change: (audience: RecordAudience | null) => Promise<void>;
}) {
  const preference = useRecordDefault('like');
  const [choice, setChoice] = useState<RecordAudience>();
  const value = choice ?? saved ?? preference;
  return (
    <>
      <RecordAudienceField value={value} onChange={setChoice} disabled={busy} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy || value === saved} onClick={() => void change(value)}>
          {saved ? m.library_subject_save() : m.reaction_like()}
        </Button>
        {saved && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => void change(null)}>
            {m.like_remove()}
          </Button>
        )}
      </div>
    </>
  );
}

import { useEffect, useRef, useState } from 'react';
import { nextVisibleRead, useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { playDifferences, type PlayInvitation, type PlayInvitationView } from '@rezics/operations/presence';
import type { Locale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { playLabels } from './play-labels';
import type { MessagingPort } from './model';

type Props = {
  locale: Locale;
  conversationId: string;
  membershipId: string;
  request: NonNullable<MessagingPort['invitation']>;
  notify: (text: string) => void;
};

export function PlayTogether(props: Props) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="sm" type="button" className="ui-control" />}>
        {playLabels(props.locale).title}
      </DialogTrigger>
      {open && <Invitation key={JSON.stringify([props.conversationId, props.membershipId])} {...props} />}
    </Dialog>
  );
}

const blank = { game: '', slots: '1', build: '', mods: '', server: '' };

function Invitation({ locale, conversationId, membershipId, request, notify }: Props) {
  const scope = { conversationId, membershipId };
  const copy = playLabels(locale);
  const active = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(true);
  const [view, setView] = useState<PlayInvitationView>();
  const [failure, setFailure] = useState('');
  const [expires, setExpires] = useState(0);
  const [sent, setSent] = useState<string>();
  const [checking, setChecking] = useState(true);
  const [checked, setChecked] = useState(false);
  const [wait, setWait] = useState<{ delay: number }>();
  useVisibleRead(wait, wait?.delay ?? null, () => setWait(undefined));
  const [entry, set] = useState(blank);
  const [copied, setCopied] = useState(false);

  async function run(input: PlayInvitation, recovering = false): Promise<void> {
    if (wait) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setPending(true);
    setChecking(input.kind === 'inspect');
    setFailure('');
    setChecked(false);
    const started = Date.now();
    const response: Awaited<ReturnType<Props['request']>> = await request(input, controller.signal).catch(() => ({
      kind: 'unavailable' as const,
    }));
    if (controller.signal.aborted) return;
    // An inspection never joins or discloses the server. Only offer, close,
    // join or full may start this one recovery after a conflict or a lost reply.
    if (response.kind !== 'ready') {
      const { status, retryAt } = response;
      const lost = response.kind === 'unavailable' && (!status || status === 408 || status >= 500);
      if (input.kind !== 'inspect' && (lost || status === 409)) {
        setChecking(true);
        try {
          await nextVisibleRead(controller.signal, Math.max(0, (retryAt ?? 0) - Date.now()));
        } catch {
          return;
        }
        if (!controller.signal.aborted && active.current === controller)
          return run({ kind: 'inspect', ...scope }, true);
        return;
      }
      if (retryAt && retryAt > Date.now()) setWait({ delay: retryAt - Date.now() });
    }
    setPending(false);
    if (response.kind !== 'ready') {
      setView(undefined);
      setFailure(
        response.kind === 'invalid'
          ? copy.invalid
          : response.kind === 'unavailable'
            ? m.messaging_page_retry()
            : copy.unavailable,
      );
      return;
    }
    const result = response.data;
    setChecked(recovering);
    if (result.state === 'open') {
      setExpires(started + result.remainingMs);
    }
    if (result.state === 'different') setFailure(copy.different);
    // Keep a player's matching details through a refresh of this invitation.
    // An unrelated offer must start with fresh details.
    const same =
      result.state === 'open' && view?.state === 'open'
        ? view.invitationId === result.invitationId
        : result.state !== 'open' && view?.state !== 'open';
    if (input.kind !== 'inspect' || !same) set(blank);
    setView(result);
  }
  useEffect(() => {
    void run({ kind: 'inspect', ...scope });
    return () => active.current?.abort();
  }, [request, conversationId, membershipId]);
  useEffect(() => {
    if (view?.state !== 'open') return;
    const timer = setTimeout(() => setView({ state: 'ended' }), Math.max(0, expires - Date.now()));
    return () => clearTimeout(timer);
  }, [view, expires]);
  const invite = view?.state === 'open' ? view : undefined;
  const guest = invite && !invite.host;
  const mods = entry.mods.trim() ? entry.mods.split(',').map((value) => value.trim()) : [];
  const valid =
    !!entry.build.trim() &&
    mods.length <= 24 &&
    mods.every((value) => value.length > 0 && value.length <= 64) &&
    new Set(mods).size === mods.length;
  const diff = invite && playDifferences(invite, { build: entry.build, mods });
  const different = !!diff && (diff.build || diff.extra.length > 0 || diff.missing.length > 0);
  const create = view && !invite && view.state !== 'joined';
  const field = (name: keyof typeof blank, label: string, maxLength: number) => (
    <label className="block min-w-0 space-y-1 text-sm font-medium">
      <span>{label}</span>
      <Input
        autoComplete="off"
        type={name === 'slots' ? 'number' : 'text'}
        maxLength={maxLength}
        value={entry[name]}
        disabled={pending}
        {...(name === 'slots' ? { min: 1, max: 999 } : {})}
        onChange={(event) => set({ ...entry, [name]: event.currentTarget.value })}
      />
    </label>
  );

  return (
    <DialogContent className="max-h-[85dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{view?.state === 'joined' ? copy.copy : copy.help}</DialogDescription>
      </DialogHeader>
      <div className="min-w-0 space-y-3 text-sm wrap-anywhere" aria-busy={pending}>
        {pending && <p role="status">{checking ? m.candidate_loading() : m.messaging_request_working()}</p>}
        {wait && <p role="status">{m.settings_retry_wait()}</p>}
        {failure && <p role="alert">{failure}</p>}
        {checked && <p role="status">{copy.checked}</p>}
        {view?.state === 'full' && <p role="status">{copy.full}</p>}
        {view?.state === 'ended' && <p role="status">{copy.end}</p>}
        {view?.state === 'joined' && (
          <>
            <Input
              readOnly
              aria-label={copy.server}
              value={view.server}
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(view.server);
                  setCopied(true);
                } catch {
                  setFailure(m.messaging_page_retry());
                }
              }}
            >
              {copied ? m.following_reading_copied() : m.following_reading_copy()}
            </Button>
          </>
        )}
        {invite && (
          <div className="space-y-1 border-b pb-3">
            <h3 className="font-semibold">
              {invite.game} · {invite.build}
            </h3>
            <p>
              {copy.seats} · {invite.slots} · {copy.until} {new Date(expires).toLocaleTimeString(locale)}
            </p>
            {!!invite.mods.length && <p>{invite.mods.join(', ')}</p>}
          </div>
        )}
        {create && (
          <>
            {field('game', m.library_bangumi_medium_game(), 80)}
            {field('server', copy.server, 160)}
            {field('slots', copy.seats, 3)}
          </>
        )}
        {(create || guest) && (
          <>
            {field('build', m.game_reader_external_version(), 48)}
            {field('mods', copy.mods, 1560)}
          </>
        )}
        {guest && diff && different && (
          <div role="status" className="space-y-1 text-muted-foreground">
            {diff.build && (
              <p>
                {copy.different} {invite.build}
              </p>
            )}
            {!!diff.missing.length && (
              <p>
                {m.library_bangumi_missing()} · {diff.missing.join(', ')}
              </p>
            )}
            {!!diff.extra.length && (
              <p>
                {copy.extra} · {diff.extra.join(', ')}
              </p>
            )}
          </div>
        )}
        {invite?.host && sent !== invite.invitationId && (
          <div className="space-y-2">
            <p>{copy.note}</p>
            <Button
              type="button"
              disabled={pending}
              onClick={() => {
                notify(copy.note);
                setSent(invite.invitationId);
              }}
            >
              {m.messaging_chat_send()}
            </Button>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {create && (
            <Button
              type="button"
              disabled={
                pending || !valid || !entry.game.trim() || !entry.server || !/^[1-9]\d{0,2}$/u.test(entry.slots)
              }
              onClick={() => void run({ ...scope, ...entry, kind: 'offer', slots: Number(entry.slots), mods })}
            >
              {copy.offer}
            </Button>
          )}
          {guest && (
            <Button
              type="button"
              disabled={pending || different || !valid}
              onClick={() =>
                void run({ ...scope, invitationId: invite.invitationId, kind: 'join', build: entry.build, mods })
              }
            >
              {copy.join}
            </Button>
          )}
          {invite && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => void run({ ...scope, invitationId: invite.invitationId, kind: 'close' })}
            >
              {guest ? m.messaging_request_decline() : m.messaging_group_cancel()}
            </Button>
          )}
          {invite?.host && (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => void run({ ...scope, invitationId: invite.invitationId, kind: 'full' })}
            >
              {copy.full}
            </Button>
          )}
          {view?.state !== 'joined' && (
            <Button
              type="button"
              variant="ghost"
              disabled={pending || !!wait}
              onClick={() => void run({ ...scope, kind: 'inspect' })}
            >
              {m.managed_refresh()}
            </Button>
          )}
        </div>
      </div>
    </DialogContent>
  );
}

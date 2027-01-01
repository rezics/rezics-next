import { verifiedShopFile, type BookGiveaway, type BookGiveawayPage, type BookGiveawayCommand } from '@rezics/client';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ChevronDown } from 'lucide-react';
import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { downloadLocalBlob } from '../../shell/local-download';
import { subjectHref } from '../../subject/subject-href';
import { economyHref, type GiveawaySearch } from '../address';
import { EconomyDirectory, EconomyLink, economyTimeText, PageMoves } from '../frame';
import { HostForm, Schedule } from './host';
import { pendingGiveaway, type GiveawayAdmission, type GiveawayRequest, type GiveawayResult } from './request';

type Visit = {
  admission: GiveawayAdmission;
  locale: string;
  subject: string;
  host: boolean;
  canSubmit: boolean;
  request: (input: GiveawayRequest, signal: AbortSignal) => Promise<GiveawayResult>;
  stillOwns: () => boolean;
  observe: (signal: AbortSignal) => Promise<boolean>;
};
type Publication = NonNullable<BookGiveaway['publication']>;

function status(item: BookGiveaway, locale: string, host: boolean) {
  const p = item.publication;
  if (!p) return m.giveaway_max({ count: item.allocation!.limit });
  switch (p.state) {
    case 'scheduled':
      return m.giveaway_scheduled({ date: economyTimeText(p.startsAt, locale) });
    case 'open':
      return m.giveaway_open({ date: economyTimeText(p.endsAt, locale) });
    case 'closed':
      return host ? m.giveaway_waiting() : m.giveaway_closed();
    case 'drawn':
      return m.giveaway_drawn({ date: economyTimeText(p.drawnAt!, locale) });
  }
}

function outcome(p: Publication, locale: string) {
  if (p.claimedAt) return m.giveaway_delivered({ date: economyTimeText(p.claimedAt, locale) });
  if (p.ticket) {
    if (p.state !== 'drawn') return m.giveaway_entered();
    return p.winners.includes(p.ticket) ? m.giveaway_won() : m.giveaway_lost();
  }
  return null;
}

function Results({ publication: p, locale }: { publication: Publication; locale: string }) {
  const peers = p.ticket ? [...p.winners, p.ticket] : p.winners;
  return (
    <div className="space-y-2 text-sm">
      {p.ticket && (
        <div className="flex flex-wrap items-center gap-x-2">
          {m.giveaway_ticket()}
          <ResourceIdentifier label={m.giveaway_ticket()} value={p.ticket} peers={peers} locale={locale} />
        </div>
      )}
      {p.state === 'drawn' &&
        (p.winners.length ? (
          <details>
            <NativeDisclosureSummary className="ui-touch-target w-fit py-1 font-medium">
              {m.giveaway_winners()} ({p.winners.length})
            </NativeDisclosureSummary>
            <ul className="grid max-h-64 gap-1 overflow-auto py-2">
              {p.winners.map((ticket) => (
                <li key={ticket} className="flex flex-wrap items-center gap-x-2">
                  <ResourceIdentifier full value={ticket} locale={locale} label={m.giveaway_winners()} />
                  {p.ticket === ticket && <span className="font-semibold">{m.giveaway_ticket()}</span>}
                </li>
              ))}
            </ul>
          </details>
        ) : (
          <p>{m.giveaway_no_entries()}</p>
        ))}
    </div>
  );
}

type Notice = Pick<BookGiveaway, 'id' | 'review'> & { text: string };

function GiveawayRow({
  item,
  visit,
  peers,
  stale,
  onResult,
}: {
  item: BookGiveaway;
  visit: Visit;
  peers: string[];
  stale: boolean;
  onResult: (notice: Notice) => void;
}) {
  const { locale, subject, host, admission, canSubmit, stillOwns, request } = visit;
  const panel = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  const active = useRef<AbortController | null>(null);
  const storage = pendingGiveaway(subject, item.id);
  const p = item.publication;
  const [pending, setPending] = useState(() => {
    const attempt = storage.read();
    return attempt?.review === item.review && admission[attempt.kind] ? attempt : null;
  });
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(!!pending);
  // The page can reconcile a lost response even when the original request is still in flight.
  useLayoutEffect(() => {
    if (!pending || busy) return;
    if (
      pending.review !== item.review ||
      !admission[pending.kind] ||
      (pending.kind === 'enter' && p?.ticket) ||
      (pending.kind === 'withdraw' && p?.ticket !== pending.ticket) ||
      (pending.kind === 'claim' && p?.claimedAt) ||
      (pending.kind === 'draw' && p?.drawnAt)
    ) {
      storage.accept(pending);
      setPending(null);
    }
  });

  const [notice, setNotice] = useState('');
  const [progress, setProgress] = useState('');
  useLayoutEffect(() => () => active.current?.abort(), []);
  useLayoutEffect(() => {
    if (notice) message.current?.focus();
  }, [notice]);
  const live = (signal: AbortSignal) => !signal.aborted && stillOwns();
  function close() {
    if (busy) return;
    setOpen(false);
    trigger.current?.focus();
  }
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (active.current || !stillOwns() || !canSubmit) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setNotice('');
    try {
      await work(controller.signal);
    } finally {
      active.current = null;
      if (live(controller.signal)) {
        setBusy(false);
        setProgress('');
      }
    }
  }
  function send(command: BookGiveawayCommand) {
    void run(async (signal) => {
      if (!storage.retain(command)) {
        setNotice(m.economy_command_storage());
        return;
      }
      setPending(command);
      const result = await request(command, signal).catch(() => ({ kind: 'uncertain' }) as const);
      if (!live(signal) || result.kind === 'denied') return;
      if (result.kind === 'deferred') return;
      const interrupted = result.kind === 'uncertain';
      if (!interrupted) {
        storage.accept(command);
        setPending(null);
      }
      const text = interrupted
        ? m.giveaway_unknown()
        : result.kind === 'accepted'
          ? m.economy_command_accepted()
          : m.giveaway_changed();
      onResult({ id: item.id, review: item.review, text });
      setNotice(text);
      await visit.observe(signal);
    });
  }
  function download() {
    void run(async (signal) => {
      try {
        const blob = await verifiedShopFile(item.file, async (offset) => {
          if (!live(signal)) throw new Error('Closed visit');
          setProgress(
            new Intl.NumberFormat(locale, { style: 'percent', roundingMode: 'floor' }).format(offset / item.file.size),
          );
          const result = await request({ kind: 'download', id: item.id, review: item.review, offset }, signal);
          if (result.kind !== 'file') throw new Error('File unavailable');
          return result.chunk;
        });
        if (live(signal)) {
          downloadLocalBlob(blob, item.file.name);
          setNotice(m.library_export_downloaded());
        }
      } catch {
        if (live(signal)) setNotice(m.economy_shop_unavailable());
      }
    });
  }
  const selected = p !== null && p.ticket !== null && p.winners.includes(p.ticket);
  const decision = () => ({ id: item.id, review: item.review, key: crypto.randomUUID(), confirm: true as const });
  const participant = p !== null && !item.own && !host;
  const canEnter = participant && p.state === 'open' && !p.ticket && admission.enter;
  const canClaim = participant && selected && !p.claimedAt && admission.claim;
  const canDraw = host && p?.state === 'closed' && admission.draw;
  const label = item.allocation
    ? m.giveaway_host()
    : p?.state === 'drawn'
      ? m.giveaway_results()
      : m.giveaway_details();
  return (
    <li
      className="min-w-0 py-4"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open && !event.defaultPrevented) {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="grid min-w-0 items-center gap-x-5 gap-y-2 @3xl:grid-cols-2">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold">
            <a
              className="ui-touch-target inline-flex items-center hover:underline"
              href={subjectHref({ id: item.subjectId, label: item.title }, locale).href}
            >
              {item.title}
            </a>
            {peers.length > 1 && (
              <ResourceIdentifier value={item.id} peers={peers} label={item.title} locale={locale} />
            )}
          </h3>
          <p className="text-sm text-muted-foreground">
            {item.host} · {item.edition}
          </p>
        </div>
        <div className="min-w-0 text-sm">
          <p>{status(item, locale, host)}</p>
          {p && (
            <p className="flex flex-wrap gap-x-3 text-muted-foreground tabular-nums">
              <span>
                {m.giveaway_copies()} {p.copies.toLocaleString(locale)}
              </span>
              <span>
                {m.giveaway_entries()} {p.entries.toLocaleString(locale)}
              </span>
              {p.drawnAt && (
                <>
                  <span>
                    {m.giveaway_selected()} {p.winners.length.toLocaleString(locale)}
                  </span>
                  <span>
                    {m.giveaway_claimed()} {p.claimed.toLocaleString(locale)}
                  </span>
                </>
              )}
            </p>
          )}
          {p && <p className="font-semibold">{item.own && !host ? m.giveaway_own() : outcome(p, locale)}</p>}
        </div>
        <Button
          ref={trigger}
          variant="outline"
          size="sm"
          className="ui-control-sm col-span-full w-full justify-between"
          aria-controls={panel}
          aria-expanded={open}
          onClick={() => (open ? close() : setOpen(true))}
        >
          {label}
          <span className="sr-only">
            {' '}
            · {item.title} · {item.edition}
          </span>
          <ChevronDown className={open ? 'rotate-180' : ''} aria-hidden />
        </Button>
      </div>
      {open && (
        <div
          id={panel}
          className="mt-4 grid min-w-0 gap-5 border-s-2 ps-4 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]"
        >
          <div className="min-w-0 space-y-2 text-sm">
            <p className="font-medium">{item.file.name}</p>
            {p && (
              <>
                <Schedule value={p} locale={locale} />
                <Results publication={p} locale={locale} />
              </>
            )}
            {pending?.kind === 'publish' && <Schedule value={pending} locale={locale} />}
          </div>
          <div className="min-w-0 space-y-3 text-sm" aria-busy={busy}>
            {p && <p className="text-muted-foreground">{m.giveaway_draw_note()}</p>}
            {pending && !busy && admission[pending.kind] ? (
              <div className="space-y-2">
                <p role="alert">
                  <strong>
                    {{
                      publish: m.giveaway_publish,
                      enter: m.giveaway_enter,
                      withdraw: m.giveaway_withdraw,
                      claim: m.giveaway_claim,
                      draw: m.giveaway_draw,
                    }[pending.kind]()}
                  </strong>{' '}
                  · {m.giveaway_unknown()}
                </p>
                <Button className="ui-control" disabled={!canSubmit} onClick={() => send(pending)}>
                  {m.giveaway_retry()}
                </Button>
              </div>
            ) : (
              canSubmit &&
              !stale &&
              !pending && (
                <>
                  {item.allocation && admission.publish && (
                    <HostForm key={item.review} item={item} locale={locale} disabled={busy} send={send} />
                  )}
                  {canDraw && (
                    <Button
                      className="ui-control"
                      disabled={busy}
                      onClick={() => send({ ...decision(), kind: 'draw' })}
                    >
                      {m.giveaway_draw()}
                    </Button>
                  )}
                  {(canEnter || canClaim) && (
                    <form
                      key={item.review}
                      className="space-y-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (canEnter) send({ ...decision(), kind: 'enter' });
                        else if (canClaim && p?.ticket) send({ ...decision(), kind: 'claim', ticket: p.ticket });
                      }}
                    >
                      <label className="flex cursor-pointer items-start gap-2 py-1">
                        <Checkbox required className="mt-0.5" disabled={busy} />
                        {m.giveaway_confirm()}
                      </label>
                      <Button type="submit" disabled={busy} className="ui-control">
                        {canEnter ? m.giveaway_enter() : m.giveaway_claim()}
                      </Button>
                    </form>
                  )}
                  {participant && p.state === 'open' && p.ticket && admission.withdraw && (
                    <Button
                      className="ui-control"
                      variant="outline"
                      disabled={busy}
                      onClick={() => send({ ...decision(), kind: 'withdraw', ticket: p.ticket! })}
                    >
                      {m.giveaway_withdraw()}
                    </Button>
                  )}
                  {participant && p.claimedAt && admission.download && (
                    <Button
                      className="ui-control h-auto max-w-full whitespace-normal"
                      disabled={busy}
                      onClick={download}
                    >
                      {m.economy_shop_download({ file: item.file.name })}
                    </Button>
                  )}
                </>
              )
            )}
            <p ref={message} tabIndex={-1} className="scroll-mt-24" role="status">
              {progress || (!pending && notice)}
            </p>
          </div>
        </div>
      )}
    </li>
  );
}

export function Giveaways({
  page,
  search,
  observedAt,
  ...visit
}: Visit & { page: BookGiveawayPage; search: GiveawaySearch; observedAt: number }) {
  const { locale, host, admission } = visit;
  const [last, setLast] = useState<Notice>();
  const [failed, setFailed] = useState<number>();
  async function observe(signal: AbortSignal) {
    const ok = await visit.observe(signal);
    if (!signal.aborted && visit.stillOwns()) setFailed(ok ? undefined : observedAt);
    return ok;
  }
  const [observedThrough, setObservedThrough] = useState(-Infinity);
  const boundary = useMemo(() => {
    const next = page.items
      .flatMap(({ publication }) => {
        const at =
          publication?.state === 'scheduled'
            ? publication.startsAt
            : publication?.state === 'open'
              ? publication.endsAt
              : undefined;
        return at ? [Date.parse(at)] : [];
      })
      .filter((time) => Number.isFinite(time) && time > observedThrough);
    const at = Math.min(...next);
    return { at, delay: Number.isFinite(at) ? Math.max(0, at - Date.now() + 250) : null };
  }, [page, observedThrough]);
  const observation = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => observation.current?.abort(), [page]);
  useVisibleRead(boundary.at, visit.canSubmit && failed !== observedAt ? boundary.delay : null, () => {
    if (!visit.stillOwns()) return;
    // Use the service's state at the scheduled boundary. A draw always waits for the host.
    setObservedThrough(Math.max(Date.now(), boundary.at));
    const controller = new AbortController();
    observation.current = controller;
    void observe(controller.signal);
  });
  const title = host ? m.giveaway_host() : m.giveaway_browse();
  const base = host ? { view: 'host' as const } : {};
  return (
    <EconomyDirectory
      id="book-giveaways"
      title={title}
      actions={
        admission.browse &&
        admission.stock && (
          <EconomyLink href={economyHref(locale, { kind: 'giveaways', search: host ? {} : { view: 'host' } })}>
            {host ? m.giveaway_browse() : m.giveaway_host()}
          </EconomyLink>
        )
      }
    >
      <p className="py-3 text-sm text-muted-foreground">{host ? m.giveaway_host_intro() : m.giveaway_free()}</p>
      {last && !page.items.some((row) => row.id === last.id && row.review === last.review) && (
        <p role="status">{last.text}</p>
      )}
      {failed === observedAt && <p role="alert">{m.economy_inventory_unavailable()}</p>}
      {!page.items.length && <p className="py-4">{host ? m.giveaway_no_stock() : m.giveaway_empty()}</p>}
      <ul className="divide-y">
        {page.items.map((item) => (
          <GiveawayRow
            key={JSON.stringify([item.id, item.review])}
            onResult={setLast}
            item={item}
            stale={failed === observedAt}
            visit={{ ...visit, observe }}
            peers={page.items.filter((peer) => peer.title === item.title).map((peer) => peer.id)}
          />
        ))}
      </ul>
      <PageMoves
        locale={locale}
        section={{ id: 'book-giveaways', title }}
        first={search.after ? { kind: 'giveaways', search: base } : undefined}
        next={page.next ? { kind: 'giveaways', search: { ...base, after: page.next } } : undefined}
      />
    </EconomyDirectory>
  );
}

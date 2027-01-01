import {
  hasOpeningTime,
  isOpeningIntent,
  openingPrice,
  type OpeningDetail,
  type OpeningIntent,
  type OpeningParticipation,
} from '@rezics/openings';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useEffect, useState, type FormEvent } from 'react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { Confirm } from './confirm';
import { DatePreference, readDatePreference } from './date-preference';
import {
  action,
  activityLabel,
  Amount,
  Check,
  grid,
  heading,
  help,
  OpeningLink,
  line,
  link,
  minor,
  money,
  span,
  Text,
  value,
  when,
  type Actions,
} from './shared';

type Props = Actions & { detail: OpeningDetail };

function terms(data: FormData, exponent: number) {
  return {
    activityIds: data.getAll('activity').map(String),
    seats: Number(data.get('seats')),
    ceiling: minor(data, 'ceiling', exponent),
    ...(value(data, 'bid') ? { bid: minor(data, 'bid', exponent) } : {}),
  };
}

export function Totals({
  detail,
  offer,
  showPrices,
}: {
  detail: OpeningDetail;
  offer: ReturnType<typeof terms>;
  showPrices: boolean;
}) {
  if (
    !Number.isInteger(offer.ceiling) ||
    !Number.isInteger(offer.bid ?? 0) ||
    !Number.isInteger(offer.seats) ||
    offer.seats < 1 ||
    offer.seats > 8
  )
    return null;
  if (offer.bid !== undefined && offer.bid > offer.ceiling)
    return <p className="text-sm text-destructive">{m.opening_bid_cap()}</p>;
  return detail.activities
    .filter((a) => offer.activityIds.includes(a.id))
    .map((a) => {
      const price = openingPrice(a, offer);
      if (price === null)
        return (
          <p key={a.id} className={help}>
            {activityLabel(detail.activities, a)} · {m.opening_below_floor()}
          </p>
        );
      return (
        showPrices && (
          <p key={a.id} className="text-sm tabular-nums">
            {activityLabel(detail.activities, a)} · {m.opening_bid_total()}{' '}
            <strong>{money(detail, price * offer.seats)}</strong>
          </p>
        )
      );
    });
}

export function RequestEditor({ detail, send, locked, draft }: Props & { draft?: OpeningIntent | undefined }) {
  const { id, version, title, timezone, mine } = detail;
  const initial = draft ?? mine?.intent;
  const [offer, setOffer] = useState<ReturnType<typeof terms> | undefined>(initial);
  const [dirty, setDirty] = useState(!!draft);
  const [error, setError] = useState('');
  const departure = useAuthoringDeparture(dirty, false, 'opening-request');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    const data = new FormData(event.currentTarget);
    const dates = readDatePreference(data, timezone);
    if (!dates) return setError(m.opening_bad_time());
    const intent = {
      ...terms(data, detail.exponent),
      noticeHours: Number(data.get('noticeHours')),
      ...dates,
    };
    if (!intent.activityIds.length) return setError(m.opening_choose());
    if (intent.bid !== undefined && intent.bid > intent.ceiling) return setError(m.opening_bid_cap());
    if (!isOpeningIntent(intent, detail)) return setError(m.opening_invalid());
    if (!hasOpeningTime(intent, Date.now())) return setError(m.opening_standing_elapsed());
    setError('');
    send({ kind: 'request', id, version, intentId: mine?.intentId ?? null, intent }, departure.release);
  }
  return (
    <form
      className="max-w-2xl"
      onSubmit={submit}
      onChange={(event) => {
        setDirty(true);
        setError('');
        setOffer(terms(new FormData(event.currentTarget), detail.exponent));
      }}
    >
      <fieldset className="grid min-w-0 gap-4" disabled={locked}>
        <PageHeading>{m.opening_request()}</PageHeading>
        <p className="font-semibold">
          {title} · {detail.venue}
        </p>
        <p className={help}>{m.opening_private()}</p>
        <div className="divide-y">
          {detail.activities.map((a) => (
            <Check
              key={a.id}
              name="activity"
              value={a.id}
              defaultChecked={initial?.activityIds.includes(a.id) ?? detail.activities.length === 1}
            >
              <span className="py-1">
                {activityLabel(detail.activities, a)} · {money(detail, a.price)}
              </span>
            </Check>
          ))}
        </div>
        <div className={grid}>
          <Text
            name="seats"
            type="number"
            label={m.library_team_seats()}
            min={1}
            max={8}
            defaultValue={initial?.seats ?? 1}
          />
          <Text
            name="noticeHours"
            type="number"
            label={m.opening_notice()}
            min={0}
            max={87600}
            defaultValue={initial?.noticeHours ?? 0}
          />
          <Amount name="ceiling" label={m.opening_ceiling()} unit={detail} initial={initial?.ceiling} />
          <Amount name="bid" label={m.opening_bid()} unit={detail} initial={initial?.bid} required={false} />
        </div>
        <p className={help}>{m.opening_bid_hint()}</p>
        <div className="grid gap-1 empty:hidden" aria-live="polite">
          {offer && !error && <Totals detail={detail} offer={offer} showPrices />}
        </div>
        <DatePreference
          initial={initial}
          zone={timezone}
          disabled={locked}
          changed={() => {
            setDirty(true);
            setError('');
          }}
        />
        {error && <p role="alert">{error}</p>}
        <div className={line}>
          <Button type="submit" className={action}>
            {mine ? m.book_count_save() : m.opening_request()}
          </Button>
          <OpeningLink className={link} search={{ id }}>
            {m.action_cancel()}
          </OpeningLink>
        </div>
      </fieldset>
    </form>
  );
}

function Availability({ detail, send, locked, mine }: Props & { mine: OpeningParticipation }) {
  const choices = detail.windows.filter((w) => mine.eligibleWindowIds.includes(w.id));
  const [chosen, setChosen] = useState(mine.availableWindowIds ?? []);
  const [dirty, setDirty] = useState(false);
  const departure = useAuthoringDeparture(dirty, false, 'opening-availability');
  const round = detail.round!;
  if (mine.availableWindowIds)
    return (
      <div className="grid gap-2">
        <h2 className={heading}>{m.opening_poll()}</h2>
        <p className={help}>
          {m.collection_reading_saved()} · {mine.availableWindowIds.length}
        </p>
        {detail.windows
          .filter((w) => mine.availableWindowIds?.includes(w.id))
          .map((w) => (
            <p key={w.id}>{span(w, detail.timezone)}</p>
          ))}
        {!mine.availableWindowIds.length && <p className={help}>{m.opening_wait()}</p>}
      </div>
    );
  if (!choices.length) return <p className={help}>{m.opening_wait()}</p>;
  return (
    <section className="grid gap-2">
      <h2 className={heading}>{m.opening_poll()}</h2>
      <p className={help}>{m.opening_check_help()}</p>
      {choices.map((w) => (
        <Check
          key={w.id}
          checked={chosen.includes(w.id)}
          disabled={locked}
          onCheckedChange={(selected) => {
            setDirty(true);
            setChosen(selected ? [...chosen, w.id] : chosen.filter((id) => id !== w.id));
          }}
        >
          {span(w, detail.timezone)}
        </Check>
      ))}
      <Button
        className={action}
        variant={chosen.length ? 'default' : 'outline'}
        disabled={locked}
        onClick={() =>
          send(
            { kind: 'respond', id: detail.id, roundId: round.roundId, intentId: mine.intentId, windowIds: chosen },
            () => setDirty(false),
          )
        }
      >
        {chosen.length ? m.opening_respond() : m.opening_none()}
      </Button>
    </section>
  );
}

function Quote({ detail, send, locked, mine }: Props & { mine: OpeningParticipation }) {
  const round = detail.round!;
  const period = detail.windows.find((w) => w.id === round.windowId);
  const offers = detail.activities.filter((a) =>
    mine.invitedActivityId ? a.id === mine.invitedActivityId : mine.standbyActivityIds.includes(a.id),
  );
  const { seats } = mine.intent;
  if (!period || !offers.length) return <p className={help}>{m.opening_wait()}</p>;
  return (
    <div className="grid gap-4">
      {offers.map((a) => {
        const price = openingPrice(a, mine.intent);
        if (price === null) return <p key={a.id}>{m.opening_below_floor()}</p>;
        const quote = seats + ' × ' + money(detail, price) + ' = ' + money(detail, price * seats);
        const identity = { id: detail.id, roundId: round.roundId, intentId: mine.intentId, activityId: a.id };
        const commitment = [
          detail.title,
          detail.venue,
          activityLabel(detail.activities, a),
          span(period, detail.timezone) + ' · ' + detail.timezone,
          quote + ' · ' + detail.currency,
          m.opening_deadline() + ' · ' + when(round.deadline, detail.timezone),
          m.opening_commitment(),
        ].join('\n');
        return (
          <section key={a.id} className="grid gap-2">
            <h2 className={heading}>{activityLabel(detail.activities, a)}</h2>
            <p className="text-sm">{span(period, detail.timezone)}</p>
            <strong className="text-lg tabular-nums">
              {quote} · {detail.currency}
            </strong>
            {mine.accepted === undefined && round.deadline > Date.now() ? (
              <>
                <p className={help}>{m.opening_commitment()}</p>
                <div className="grid">
                  <Confirm
                    label={mine.invitedActivityId ? m.opening_accept() : m.opening_standby()}
                    description={commitment}
                    disabled={locked}
                    onConfirm={() =>
                      send(
                        mine.invitedActivityId
                          ? { kind: 'confirm', ...identity, accept: true }
                          : { kind: 'standby', ...identity },
                      )
                    }
                  />
                </div>
              </>
            ) : (
              <p role="status">{mine.accepted ? m.economy_funding_confirmed() : m.opening_wait()}</p>
            )}
            {mine.invitedActivityId && mine.accepted !== false && (
              <Confirm
                destructive
                label={m.opening_skip()}
                description={
                  activityLabel(detail.activities, a) +
                  '\n' +
                  span(period, detail.timezone) +
                  ' · ' +
                  detail.timezone +
                  '\n' +
                  m.opening_wait()
                }
                disabled={locked}
                onConfirm={() => send({ kind: 'confirm', ...identity, accept: false })}
              />
            )}
          </section>
        );
      })}
    </div>
  );
}

export function Participation({ detail, locked, send }: Props) {
  const { mine, round, phase, timezone, id } = detail;
  const requested = mine?.intent;
  // A long-lived page can cross the reply deadline without a read. A
  // confirmation can still be revoked until the organizer makes a booking.
  const deadline = round?.deadline;
  const [, wake] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    let timeout: ReturnType<typeof setTimeout>;
    function tick() {
      const delay = deadline! - Date.now();
      if (delay <= 0) wake((value) => value + 1);
      else timeout = setTimeout(tick, Math.min(2_147_483_647, delay));
    }
    tick();
    return () => clearTimeout(timeout);
  }, [deadline]);
  const expired = round && round.deadline <= Date.now();
  if (mine?.bookingRoundId)
    return (
      <OpeningLink className={link} search={{ id, view: 'history', roundId: mine.bookingRoundId }}>
        {m.opening_booked()}
      </OpeningLink>
    );
  if (phase === 'retired' && !mine) return null;
  if (!mine && detail.full) return <p>{m.opening_full()}</p>;
  const labels = detail.activities
    .filter((a) => requested?.activityIds.includes(a.id))
    .map((a) => activityLabel(detail.activities, a))
    .join(' / ');
  return (
    <aside className="grid min-w-0 content-start gap-4 rounded-2xl border bg-card p-4 text-card-foreground sm:p-5">
      {round && (
        <p className="text-sm font-medium">
          {expired ? m.economy_membership_expired() : m.opening_deadline()} · {when(round.deadline, timezone)}
        </p>
      )}
      {mine && round && phase === 'poll' && (!expired || mine.availableWindowIds) && (
        <Availability key={round.roundId + mine.intentId} detail={detail} mine={mine} locked={locked} send={send} />
      )}
      {mine && round && phase === 'confirm' && <Quote detail={detail} mine={mine} locked={locked} send={send} />}
      {mine && requested ? (
        <section className="grid gap-2 border-t pt-3 first:border-0 first:pt-0">
          <h2 className={heading}>{m.opening_my_request()}</h2>
          {round && <p>{labels}</p>}
          <Totals detail={detail} offer={requested} showPrices={!round} />
          <p className={help}>
            {m.library_team_seats()} · {requested.seats}
            <br />
            {m.opening_ceiling()} · {money(detail, requested.ceiling)}
            {requested.bid !== undefined && (
              <>
                <br />
                {m.opening_bid()} · {money(detail, requested.bid)}
              </>
            )}
            <br />
            {m.opening_notice()} · {requested.noticeHours}
            {requested.from !== undefined && (
              <>
                <br />
                {m.opening_start()} · {when(requested.from, timezone)}
              </>
            )}
            {requested.until !== undefined && (
              <>
                <br />
                {m.opening_end()} · {when(requested.until, timezone)}
              </>
            )}
          </p>
          <div className={line}>
            {phase === 'pool' && (
              <OpeningLink className={link} search={{ id, edit: 'request' }}>
                {m.opening_edit()}
              </OpeningLink>
            )}
            <Confirm
              destructive
              label={m.messaging_page_withdraw_request()}
              description={[detail.title, labels, m.opening_withdraw_help()].join('\n')}
              disabled={locked}
              onConfirm={() => send({ kind: 'withdraw', id, intentId: mine.intentId })}
            />
          </div>
        </section>
      ) : (
        <>
          <p className={help}>{m.opening_private()}</p>
          <OpeningLink className={buttonVariants({ className: action })} search={{ id, edit: 'request' }}>
            {m.opening_request()}
          </OpeningLink>
        </>
      )}
    </aside>
  );
}

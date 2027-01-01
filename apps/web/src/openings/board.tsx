import type { OpeningAttempt, OpeningCard, OpeningDetail, OpeningPhase } from '@rezics/openings';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { useRouter } from '@tanstack/react-router';
import { ArrowUpRight, CalendarDays, Check, MapPin, Plus, Ticket } from 'lucide-react';
import { CopyLink } from '../media/copy-link';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { SubjectField } from '../subject/choice-field';
import { SubjectLink, useSubjectLabels } from '../subject/public-labels';
import { Confirm } from './confirm';
import { Planner } from './planner';
import { Participation } from './participant';
import {
  action,
  activityLabel,
  heading,
  help,
  OpeningLink,
  href,
  line,
  link,
  money,
  section,
  span,
  when,
  type Actions,
  type Address,
} from './shared';

function stage(phase: OpeningPhase) {
  return {
    pool: m.opening_pool(),
    poll: m.opening_poll(),
    confirm: m.opening_confirm(),
    retired: m.economy_prediction_closed(),
  }[phase];
}

function Empty() {
  return <p className={help}>{m.opening_empty()}</p>;
}

export function Directory({
  items,
  search,
  remember,
}: {
  items: OpeningCard[];
  search: Address;
  remember: (id: string) => void;
}) {
  const router = useRouter();
  const view = search.view ?? 'directory';
  const { subjectId } = search;
  const labels = useSubjectLabels(subjectId ? [subjectId] : []);
  const peers = identityPeers(
    items,
    (card) => card.id,
    (card) => [card.title, card.venue, card.region],
  );
  const views = [
    ['directory', m.library_browse()],
    ['standing', m.opening_standing()],
    ['inbox', m.inbox_heading()],
    ['mine', m.opening_mine()],
    ['hosting', m.opening_hosting()],
  ] as const;
  return (
    <>
      <div className={line + ' justify-between'}>
        <nav aria-label={m.opening_title()} className={line}>
          {views.map(([key, label]) => (
            <OpeningLink
              key={key}
              aria-current={key === view ? 'page' : undefined}
              className={link + (view === key ? ' underline underline-offset-8' : ' text-muted-foreground')}
              search={{ view: key }}
            >
              {label}
            </OpeningLink>
          ))}
        </nav>
        <OpeningLink
          className={buttonVariants({ className: action })}
          search={{ edit: 'create', ...(subjectId ? { subjectId } : {}) }}
        >
          <Plus className="size-4" aria-hidden />
          {m.opening_create()}
        </OpeningLink>
      </div>
      {view === 'directory' &&
        (subjectId ? (
          <div className={line}>
            <SubjectLink id={subjectId} labels={labels} />
            <OpeningLink className={link} search={{}}>
              {m.library_state_all()}
            </OpeningLink>
          </div>
        ) : (
          <NativeDisclosure label={m.nav_search() + ' · ' + m.home_card_kind_subject()}>
            <SubjectField
              label={m.home_card_kind_subject()}
              onSelect={(id) => void router.navigate({ href: href({ subjectId: id }) })}
            />
          </NativeDisclosure>
        ))}
      {view === 'directory' && (
        <OpeningLink className={link} search={{ edit: 'standing', ...(subjectId ? { subjectId } : {}) }}>
          {m.opening_save_standing()}
        </OpeningLink>
      )}
      {items.length ? (
        <ul className="divide-y border-y">
          {items.map((card) => (
            <li key={card.id}>
              <OpeningLink
                className="group grid min-w-0 gap-1 py-4 @2xl:grid-cols-[1fr_auto] @2xl:gap-x-8"
                search={{ id: card.id }}
                id={'opening-' + card.id}
                onClick={() => remember(card.id)}
              >
                <span className="font-semibold tracking-tight group-hover:underline">
                  {card.title} {peers.has(card.id) && shortenIdentifier(card.id, peers.get(card.id))}
                  <ArrowUpRight aria-hidden className="inline size-4" />
                </span>
                <span className="text-sm font-medium text-primary @2xl:text-end">
                  {card.booked ? m.opening_booked() : stage(card.phase)}
                </span>
                <span className={help}>
                  {[card.venue, card.region].filter(Boolean).join(' · ')} ·{' '}
                  {card.activities.map((a) => a.title + ' · ' + a.version).join(' / ')}
                </span>
                <span className="text-sm tabular-nums @2xl:text-end">
                  {[...new Set(card.activities.map((a) => money(card, a.price)))].join(' / ')}
                </span>
              </OpeningLink>
            </li>
          ))}
        </ul>
      ) : (
        <Empty />
      )}
    </>
  );
}

export function Programme({ detail }: { detail: OpeningDetail }) {
  const { activities, windows, timezone } = detail;
  const labels = useSubjectLabels(activities.flatMap((a) => (a.subjectId ? [a.subjectId] : [])));
  return (
    <div className="grid min-w-0 content-start">
      {activities.map((a) => (
        <article
          key={a.id}
          className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1 border-t py-4"
        >
          <h2 className={heading}>{a.title}</h2>
          <strong className="pt-1 text-end tabular-nums">{money(detail, a.price)}</strong>
          <p className={help + ' col-span-2'}>
            {a.version} · {a.room} · {m.opening_min()} {a.min} · {m.opening_capacity()} {a.capacity}
          </p>
          {a.subjectId && <SubjectLink id={a.subjectId} labels={labels} />}
        </article>
      ))}
      <section className={section}>
        <h2 className={heading}>{m.opening_windows()}</h2>
        {windows.length ? (
          windows.map((w) => (
            <div className="grid gap-1" key={w.id}>
              <p className="text-sm font-medium">
                {span(w, timezone)} {!w.available && ' · ' + m.book_reader_step_unavailable()}
              </p>
              <p className={help}>
                {activities
                  .filter((a) => w.activityIds.includes(a.id))
                  .map((a) => a.title)
                  .join(' / ')}
              </p>
            </div>
          ))
        ) : (
          <p className={help}>{m.opening_undated()}</p>
        )}
      </section>
    </div>
  );
}

export function Detail({ detail, send, locked }: Actions & { detail: OpeningDetail }) {
  const { id, organizer, phase } = detail;
  const host = organizer && phase !== 'retired';
  return (
    <>
      <div className="grid min-w-0 gap-2 rounded-2xl bg-teal-950 px-4 py-3 text-white @xl:gap-3 @xl:px-6 @xl:py-5">
        <div className={line + ' text-sm'}>
          <span className="inline-flex items-center gap-1.5 font-semibold text-teal-200">
            <Ticket className="size-4" aria-hidden />
            {stage(phase)}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <MapPin className="size-4 shrink-0" aria-hidden />
            {detail.venue}
          </span>
          <span className="text-teal-100">
            {[detail.region, detail.timezone, detail.currency].filter(Boolean).join(' · ')}
          </span>
        </div>
        <PageHeading className="text-2xl sm:text-3xl @xl:text-4xl">{detail.title}</PageHeading>
        {detail.description && <p className="whitespace-pre-line text-sm leading-relaxed">{detail.description}</p>}
        <div className={line + ' text-sm [&_a]:text-white'}>
          {host && phase === 'pool' && (
            <OpeningLink className={link} search={{ id, edit: 'revise' }}>
              {m.opening_revise()}
            </OpeningLink>
          )}
          <OpeningLink className={link} search={{ id, view: 'history' }}>
            <CalendarDays aria-hidden className="size-4" />
            {m.opening_history()}
          </OpeningLink>
          {phase !== 'retired' && (
            <div className="min-w-0 text-white [&_button]:border-teal-400/50 [&_button]:bg-teal-900 [&_button]:text-white [&_button:hover]:bg-teal-800 [&_textarea]:text-foreground">
              <CopyLink href={href({ id })} />
            </div>
          )}
        </div>
      </div>
      {host && <Planner detail={detail} organizer={organizer} send={send} locked={locked} />}
      {host && !detail.windows.length && <Programme detail={detail} />}
      {host ? (
        <NativeDisclosure label={detail.mine ? m.opening_my_request() : m.opening_request()} open={!!detail.mine}>
          <Participation detail={detail} send={send} locked={locked} />
        </NativeDisclosure>
      ) : (
        <div className="grid min-w-0 items-start gap-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(17rem,40%)]">
          <div className="min-w-0 @3xl:col-start-2 @3xl:row-start-1">
            <Participation detail={detail} send={send} locked={locked} />
          </div>
          <Programme detail={detail} />
        </div>
      )}
      {host && phase === 'pool' && (
        <div className={line + ' border-t pt-4'}>
          <Confirm
            label={m.opening_retire()}
            destructive
            description={detail.title + '\n' + m.opening_retire_help()}
            disabled={locked}
            onConfirm={() => send({ kind: 'retire', id, version: detail.version })}
          />
        </div>
      )}
    </>
  );
}

export function History({
  detail,
  records,
  single,
  send,
  locked,
}: Actions & { detail: OpeningDetail; records: OpeningAttempt[]; single: boolean }) {
  return (
    <>
      <PageHeading>{single ? records[0]?.title : m.opening_history()}</PageHeading>
      {!single && <p>{detail.title}</p>}
      {records.length ? (
        records.map((record) => {
          const label = {
            released: m.opening_released(),
            booked: m.opening_booked(),
            cancelled: m.library_bulk_status_cancelled(),
            fulfilled: m.opening_fulfilled(),
          }[record.status];
          const time = record.window ? span(record.window, record.timezone) : when(record.createdAt, record.timezone);
          const subject = [record.title, record.venue, time, record.timezone].join(' · ');
          const identity = { id: detail.id, version: detail.version, roundId: record.roundId };
          return (
            <article key={record.roundId} className={section}>
              <h2 className={heading + ' flex items-center gap-2'}>
                {record.mine && <Check aria-hidden className="size-5" />}
                {label}
              </h2>
              <p>
                {record.title === detail.title || single ? [record.venue, time, record.timezone].join(' · ') : subject}
              </p>
              {record.activities.map((a) => {
                const personal = record.mine?.activityId === a.id ? record.mine : null;
                const aggregate = record.plan?.lines.find((l) => l.activityId === a.id);
                if (!record.plan && record.mine && !personal) return null;
                return (
                  <p key={a.id} className={help}>
                    {activityLabel(record.activities, a)} · {m.opening_floor()} {money(record, a.price)}
                    {aggregate && (
                      <>
                        {' '}
                        · {m.library_team_seats()} {aggregate.seats} · {money(record, aggregate.revenue)}
                      </>
                    )}
                    {personal && (
                      <strong className="mt-1 block text-base text-foreground tabular-nums">
                        {m.opening_bid_total()} · {personal.seats} × {money(record, personal.unitPrice)} ={' '}
                        {money(record, personal.unitPrice * personal.seats)}
                      </strong>
                    )}
                  </p>
                );
              })}
              {record.plan && (
                <p className="font-semibold">
                  {m.opening_net()} · {money(record, record.plan.net)}
                </p>
              )}
              {detail.owned && record.status === 'booked' && (
                <div className={line}>
                  <Confirm
                    label={m.opening_fulfill()}
                    description={subject}
                    disabled={locked || !record.window || record.window.end > Date.now()}
                    onConfirm={() => send({ kind: 'fulfill', ...identity })}
                  />
                  <Confirm
                    label={m.opening_cancel_booking()}
                    destructive
                    description={subject + '\n' + m.opening_cancel_help()}
                    disabled={locked}
                    onConfirm={() => send({ kind: 'cancel', ...identity })}
                  />
                </div>
              )}
            </article>
          );
        })
      ) : (
        <Empty />
      )}
    </>
  );
}

import {
  hasOpeningTime,
  openingPrice,
  type OpeningPage,
  type StandingMatch,
  type StandingPreferences,
  type StandingRecord,
} from '@rezics/openings';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowUpRight, LockKeyhole, Plus } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { ResourceIdentifier } from '../../resource-identifier';
import { PageHeading } from '../../shell/page-heading';
import { SubjectLink, useSubjectLabels } from '../../subject/public-labels';
import { Confirm } from '../confirm';
import {
  action,
  activityLabel,
  heading,
  help,
  OpeningLink,
  line,
  link,
  money,
  section,
  span,
  when,
  type Actions,
  type Address,
} from '../shared';
import { StandingEditor } from './editor';

type Props = Actions & { page: OpeningPage; search: Address; restart: () => void };

function availability({ from, until, timezone }: StandingPreferences) {
  if (from === undefined && until === undefined) return m.access_no_time_limit();
  const dates =
    from === undefined
      ? m.access_no_start({ end: when(until!, timezone) })
      : until === undefined
        ? m.access_no_end({ start: when(from, timezone) })
        : span({ start: from, end: until }, timezone);
  return dates + ' · ' + timezone;
}

function constraints(p: StandingPreferences) {
  return [
    m.library_team_seats() + ' · ' + p.seats,
    m.opening_ceiling() + ' · ' + money(p, p.ceiling) + ' ' + p.currency,
    ...(p.bid !== undefined ? [m.opening_bid() + ' · ' + money(p, p.bid)] : []),
    m.opening_notice() + ' · ' + p.noticeHours,
    availability(p),
  ];
}

function SavedList({ records }: { records: StandingRecord[] }) {
  const labels = useSubjectLabels(records.flatMap((r) => (r.preferences ? [r.preferences.subjectId] : [])));
  const peers = identityPeers(
    records,
    (r) => r.standingId,
    ({ preferences: p }) => (p ? [labels.get(p.subjectId), p.experienceVersion, p.region] : []),
  );
  return (
    <>
      <div className={line + ' justify-between'}>
        <PageHeading>{m.opening_standing()}</PageHeading>
        <OpeningLink className={buttonVariants({ className: action })} search={{ edit: 'standing' }}>
          <Plus className="size-4" aria-hidden />
          {m.opening_save_standing()}
        </OpeningLink>
      </div>
      <p className={help}>{m.opening_standing_about()}</p>
      {records.length ? (
        <ul className="divide-y border-y">
          {records.map(({ standingId, preferences: p }) => {
            const label = p && labels.get(p.subjectId);
            return (
              <li key={standingId} className="flex min-w-0 flex-wrap items-center gap-x-3">
                <OpeningLink search={{ view: 'standing', standingId }} className="group grid min-w-0 grow gap-1 py-4">
                  <span className="font-semibold group-hover:underline">
                    {p ? (label ?? m.subject_value_unlabelled()) : m.opening_standing_hidden()}
                    <ArrowUpRight aria-hidden className="ms-1 inline size-4" />
                  </span>
                  {p && (
                    <>
                      <span>
                        {p.experienceVersion} · {p.region}
                      </span>
                      <span className={help}>{availability(p)}</span>
                    </>
                  )}
                </OpeningLink>
                {(!label || peers.has(standingId)) && (
                  <ResourceIdentifier value={standingId} label={m.opening_my_request()} peers={peers.get(standingId)} />
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={section}>{m.opening_standing_list_empty()}</p>
      )}
    </>
  );
}

type Target = StandingRecord & { preferences: StandingPreferences };
type ListingProps = Actions & { saved: Target; match: StandingMatch; peers: readonly string[] | undefined };

function Listing({ saved, match, peers, locked, send }: ListingProps) {
  const { standingId, revision, preferences: p } = saved;
  const { id, title, venue, timezone, activities, version, requested, booked } = match;
  const waiting = !match.windows.length;
  return (
    <article className={section}>
      <div className={line}>
        <h3 className="text-lg font-semibold">
          <OpeningLink search={{ id }} className={link}>
            {venue} · {title}
            <ArrowUpRight aria-hidden className="size-4 shrink-0" />
          </OpeningLink>
        </h3>
        {peers && <ResourceIdentifier label={m.opening_venue()} value={id} peers={peers} />}
      </div>
      {activities.map((activity) => {
        const room = activityLabel(activities, activity);
        const dates = match.windows
          .filter((w) => w.activityIds.includes(activity.id))
          .sort((a, b) => a.start - b.start)
          .map((w) => span(w, timezone));
        const unit = openingPrice(activity, p);
        if (unit === null || (!waiting && !dates.length)) return null;
        const floor = m.opening_floor() + ' · ' + money(match, activity.price);
        const price =
          p.seats + ' × ' + money(match, unit) + ' = ' + money(match, unit * p.seats) + ' ' + match.currency;
        const review = [
          venue + ' · ' + match.region + ' · ' + title + (peers ? ' · ' + shortenIdentifier(id, peers) : ''),
          room,
          ...(waiting ? [m.opening_undated()] : []),
          floor,
          m.opening_bid_total() + ' · ' + price,
          '',
          ...constraints(p),
          '',
          m.opening_standing_move_help(),
          ...(waiting ? [] : ['', m.opening_windows() + ' · ' + timezone, ...dates]),
        ].join('\n');
        return (
          <div
            key={activity.id}
            className="grid min-w-0 items-start gap-2 @2xl:grid-cols-[minmax(0,1fr)_minmax(14rem,35%)]"
          >
            <div className="grid min-w-0 gap-2">
              <p>{room}</p>
              {waiting ? (
                <p className="text-sm font-medium">{m.opening_undated()}</p>
              ) : (
                <p className={help}>
                  {dates[0]} · {timezone}
                </p>
              )}
              {dates.length > 1 && (
                <NativeDisclosure label={m.opening_windows() + ' (+' + (dates.length - 1) + ')'}>
                  <ul className="grid gap-1 text-sm">
                    {dates.slice(1).map((date, i) => (
                      <li key={i}>{date}</li>
                    ))}
                  </ul>
                </NativeDisclosure>
              )}
            </div>
            <div className="grid min-w-0 justify-items-start gap-2 @2xl:justify-items-end">
              {requested || booked ? (
                <p className={help}>{floor}</p>
              ) : (
                <>
                  {p.bid !== undefined && <p className={help}>{floor}</p>}
                  <strong className="tabular-nums">{price}</strong>
                  <Confirm
                    label={m.opening_standing_move()}
                    description={review}
                    disabled={locked}
                    onConfirm={() =>
                      send({ kind: 'convertStanding', standingId, revision, id, version, activityId: activity.id })
                    }
                  />
                </>
              )}
            </div>
          </div>
        );
      })}
      {(booked || requested) && (
        <OpeningLink className={link} search={{ id }}>
          {booked ? m.opening_booked() : m.opening_my_request()}
        </OpeningLink>
      )}
    </article>
  );
}

function Detail({ saved, page, restart, send, locked }: Omit<Props, 'search'> & { saved: StandingRecord }) {
  const { standingId, revision, preferences: p } = saved;
  const labels = useSubjectLabels(p ? [p.subjectId] : []);
  const matches = page.matches ?? [];
  const peers = identityPeers(
    matches,
    (item) => item.id,
    (item) => [item.title, item.venue, item.region],
  );
  const remove = [
    ...(p ? [labels.get(p.subjectId) ?? p.subjectId, p.experienceVersion, p.region] : [standingId]),
    m.opening_standing_remove_help(),
  ].join('\n');
  const elapsed = p && !hasOpeningTime(p, Date.now());
  return (
    <>
      <div className={line + ' justify-between'}>
        <OpeningLink className={link} search={{ view: 'standing' }}>
          {m.opening_standing()}
        </OpeningLink>
        {p && (
          <OpeningLink className={link} search={{ edit: 'standing', standingId }}>
            {m.opening_edit()}
          </OpeningLink>
        )}
      </div>
      <section className="grid min-w-0 gap-2 rounded-2xl bg-muted/60 px-4 py-3 @2xl:grid-cols-2 @2xl:items-center @2xl:gap-6 sm:p-5">
        <div className="grid min-w-0 gap-1">
          <PageHeading className="text-2xl sm:text-2xl">{p?.experienceVersion ?? m.opening_my_request()}</PageHeading>
          {p && (
            <div className={line}>
              <SubjectLink id={p.subjectId} labels={labels} />
              <span className="text-sm text-muted-foreground">· {p.region}</span>
            </div>
          )}
        </div>
        {p ? (
          <ul className={help + ' flex flex-wrap gap-x-4 gap-y-0.5'}>
            {constraints(p).map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        ) : (
          <p>{m.opening_standing_hidden()}</p>
        )}
      </section>
      {p && (
        <section className="grid min-w-0 content-start gap-1">
          <h2 className={heading}>{m.opening_standing_matches()}</h2>
          {matches.map((match) => (
            <Listing
              key={match.id}
              match={match}
              saved={{ ...saved, preferences: p }}
              peers={peers.get(match.id)}
              locked={locked}
              send={send}
            />
          ))}
          {!matches.length && (
            <div className={section}>
              <p>{elapsed ? m.opening_standing_elapsed() : m.opening_standing_none()}</p>
              {page.nextCursor && <p className={help}>{m.opening_standing_more()}</p>}
              {!elapsed && !page.nextCursor && (
                <Button
                  variant="outline"
                  className={action + ' justify-self-start'}
                  disabled={locked}
                  onClick={restart}
                >
                  {m.managed_refresh()}
                </Button>
              )}
            </div>
          )}
        </section>
      )}
      <footer className={line + ' justify-between border-t pt-4'}>
        {p && (matches.length > 0 || !page.nextCursor) && (
          <p className={help + ' flex max-w-xl items-start gap-2'}>
            <LockKeyhole aria-hidden className="mt-0.5 size-4 shrink-0" />
            {m.opening_standing_about()}
          </p>
        )}
        <Confirm
          destructive
          label={m.opening_standing_remove()}
          description={remove}
          disabled={locked}
          onConfirm={() => send({ kind: 'removeStanding', standingId, revision })}
        />
      </footer>
    </>
  );
}

export default function Standing({ page, search, restart, send, locked }: Props) {
  const saved = page.standingRequest;
  if (search.edit === 'standing' && (!search.standingId || saved?.preferences)) {
    return (
      <StandingEditor
        subjectId={search.subjectId}
        saved={saved}
        known={page.standingRequests ?? []}
        send={send}
        locked={locked}
      />
    );
  }
  if (saved) return <Detail saved={saved} page={page} restart={restart} send={send} locked={locked} />;
  return <SavedList records={page.standingRequests ?? []} />;
}

import {
  isOpeningIntent,
  type OpeningCommand,
  type OpeningDetail,
  type OpeningPage,
  type StandingPreferences,
} from '@rezics/openings';
import { m } from '../paraglide/messages.js';
import { SubjectLink, useSubjectLabels } from '../subject/public-labels';
import { Programme } from './board';
import { Totals } from './participant';
import { activityLabel, constraints, heading, help, money, span } from './shared';

export type OpeningEdit = Extract<OpeningCommand, { kind: 'request' | 'revise' | 'saveStanding' }>;

export function acceptsRequest(detail: OpeningDetail) {
  return (
    detail.phase !== 'retired' &&
    !detail.booked &&
    (!detail.full || !!detail.mine) &&
    (!detail.mine || detail.phase === 'pool')
  );
}

/** Only seed another editor. The editor validates all fields at its next explicit save. */
export function canKeepEdit(command: OpeningEdit, before: OpeningPage, current: OpeningPage) {
  if (command.kind === 'saveStanding') {
    const next = current.standingRequest;
    return (
      !!next && next.standingId === command.standingId && next.preferences?.subjectId === command.preferences.subjectId
    );
  }
  const prior = before.detail;
  const next = current.detail;
  if (
    !prior ||
    !next ||
    next.id !== command.id ||
    next.currency !== prior.currency ||
    next.exponent !== prior.exponent ||
    next.timezone !== prior.timezone
  )
    return false;
  if (command.kind === 'revise') return !!next.organizer && next.phase === 'pool';
  return (
    acceptsRequest(next) &&
    (next.mine?.intentId ?? null) === command.intentId &&
    isOpeningIntent(command.intent, next) &&
    command.intent.activityIds.every((id) => {
      const a = prior.activities.find((item) => item.id === id);
      const b = next.activities.find((item) => item.id === id);
      return !!a && !!b && a.subjectId === b.subjectId && a.version === b.version;
    })
  );
}

function StandingTerms({ terms }: { terms: StandingPreferences }) {
  const labels = useSubjectLabels([terms.subjectId]);
  return (
    <>
      <SubjectLink id={terms.subjectId} labels={labels} />
      <p>
        {terms.experienceVersion} · {terms.region}
      </p>
      {constraints(terms).map((text) => (
        <p key={text}>{text}</p>
      ))}
    </>
  );
}

function Costs({ detail }: { detail: OpeningDetail }) {
  const definition = detail.organizer?.definition;
  if (!definition) return null;
  const { resources, activities, windows, automatic } = definition;
  return (
    <>
      <p>{detail.visibility === 'listed' ? m.opening_listed() : m.opening_unlisted()}</p>
      {automatic && (
        <p>{m.opening_auto_status({ poll: String(automatic.pollHours), confirm: String(automatic.confirmHours) })}</p>
      )}
      {resources.length > 0 && <h3 className={heading}>{m.opening_resources()}</h3>}
      {resources.map((resource) => (
        <p key={resource.id}>
          {resource.name} · {m.opening_capacity()} {resource.capacity} · {m.opening_activation()}{' '}
          {money(detail, resource.cost)} ·{' '}
          {resource.available ? m.economy_available() : m.book_reader_step_unavailable()}
        </p>
      ))}
      {activities.map((activity) => (
        <p key={activity.id}>
          {activityLabel(activities, activity)} · {m.opening_cost()} {money(detail, activity.cost)}
          {activity.requirements.map((requirement) => (
            <span key={requirement.resourceId}>
              {' '}
              · {resources.find((item) => item.id === requirement.resourceId)?.name} × {requirement.units}
            </span>
          ))}
        </p>
      ))}
      {windows.map((window) => (
        <p key={window.id}>
          {span(window, detail.timezone)} · {m.opening_shift()} {money(detail, window.cost)}
        </p>
      ))}
    </>
  );
}

export function EditorTerms({
  page,
  command,
  compatible,
}: {
  page: OpeningPage;
  command: OpeningEdit;
  compatible: boolean;
}) {
  const { detail, standingRequest } = page;
  if (command.kind === 'saveStanding')
    return standingRequest?.preferences ? (
      <StandingTerms terms={standingRequest.preferences} />
    ) : (
      <p>{m.opening_standing_hidden()}</p>
    );
  if (!detail) return null;
  return (
    <>
      <p className="font-medium">
        {detail.title} · {detail.venue}
      </p>
      <p className={help}>{[detail.region, detail.timezone, detail.currency].filter(Boolean).join(' · ')}</p>
      {detail.description && <p className="whitespace-pre-wrap">{detail.description}</p>}
      {command.kind === 'request' && detail.mine && (
        <>
          <h3 className={heading}>{m.opening_request()}</h3>
          <p>
            {detail.activities
              .filter((item) => detail.mine!.intent.activityIds.includes(item.id))
              .map((item) => activityLabel(detail.activities, item))
              .join(' / ')}
          </p>
          {constraints({
            ...detail.mine.intent,
            timezone: detail.timezone,
            exponent: detail.exponent,
            currency: detail.currency,
          }).map((text) => (
            <p key={text}>{text}</p>
          ))}
        </>
      )}
      <Programme detail={detail} />
      {command.kind === 'request' && compatible && <Totals detail={detail} offer={command.intent} showPrices />}
      {command.kind === 'revise' && <Costs detail={detail} />}
    </>
  );
}

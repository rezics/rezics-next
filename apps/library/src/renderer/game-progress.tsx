import type { ProgressScalarMeasure } from '@rezics/progress';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { useState } from 'react';
import type { ActivityChoice, ActivityItem, ActivityView, GameProgressUnit } from '../shared/activity-cloud';
import { Identifier } from './identifier';

type Session = Extract<ActivityView, { kind: 'progress' }>['sessions'][number];
type Add = (choice: ActivityChoice) => void;
const labels = { minute: 'Minutes', percent: 'Percent', both: 'Minutes and percent' };

function measureLabel({ unit, amount, total }: ProgressScalarMeasure) {
  const name = unit === 'minute' || unit === 'percent' ? labels[unit] : unit;
  if (amount === null && total === null) return name + ' not recorded';
  const value = (amount ?? '—') + (total === null ? '' : ' / ' + total);
  return value + (unit === 'percent' ? '%' : unit === 'minute' ? ' min' : ' ' + unit);
}

type SessionProps = {
  session: Session;
  add: Add;
  peers: readonly string[] | undefined;
};

function MeasureEditor({ session, add, peers }: SessionProps) {
  const { id: sessionId, measures } = session;
  const units = measures.flatMap<GameProgressUnit>(({ unit }) =>
    unit === 'minute' || unit === 'percent' ? [unit] : [],
  );
  const [selected, setSelected] = useState<GameProgressUnit>();
  const [drafts, setDrafts] = useState<Partial<Record<GameProgressUnit, string>>>({});
  const unit = selected ?? units[0];
  const title = session.startedAt + (peers ? ' ' + shortenIdentifier(sessionId, peers) : '');
  if (!unit) return null;
  const amount = drafts[unit] ?? '';
  return (
    <>
      {units.length > 1 && (
        <RadioGroup
          className="flex flex-wrap gap-4"
          aria-label={'Update session ' + title}
          value={unit}
          onValueChange={setSelected}
        >
          {units.map((value) => (
            <label className="flex items-center gap-2" key={value}>
              <RadioGroupItem value={value} />
              {labels[value]}
            </label>
          ))}
        </RadioGroup>
      )}
      <div className="actions">
        <Input
          className="max-w-40"
          type="number"
          min={0}
          max={unit === 'percent' ? 100 : (measures.find((item) => item.unit === unit)?.total ?? undefined)}
          step={unit === 'percent' ? '0.01' : 'any'}
          value={amount}
          aria-label={'New ' + unit + ' amount for session ' + title}
          placeholder={unit === 'percent' ? 'Percent' : 'Total minutes'}
          onChange={(event) => setDrafts({ ...drafts, [unit]: event.currentTarget.value })}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={!amount}
          onClick={() => add({ kind: 'record', sessionId, unit, amount })}
        >
          {unit === 'percent' ? 'Queue percent' : 'Queue minutes'}
        </Button>
      </div>
    </>
  );
}

function SessionEditor({ session, add, peers, queued }: SessionProps & { queued: boolean }) {
  const { id: sessionId, state, measures } = session;
  return (
    <li className="grid min-w-0 gap-2 border-t py-3">
      <strong className="wrap-anywhere">
        {state} · {session.startedAt} {peers && <Identifier value={sessionId} peers={peers} label="Session" />}
      </strong>
      <NativeDisclosure label="Session details">
        <p>
          Revision {session.revision} · <Identifier value={sessionId} full label="Session" />
        </p>
        {session.versionSubjectId && (
          <p>
            Version <Identifier value={session.versionSubjectId} full label="Version" />
          </p>
        )}
      </NativeDisclosure>
      <p className="wrap-anywhere">
        {measures.length ? measures.map(measureLabel).join(' · ') : session.mode + ' · ' + session.unit}
      </p>
      {state === 'active' &&
        (queued ? (
          <p className="muted">Send or discard the queued change for this session first.</p>
        ) : (
          <>
            <MeasureEditor session={session} add={add} peers={peers} />
            <div className="actions">
              <Button size="sm" variant="outline" onClick={() => add({ kind: 'complete', sessionId })}>
                Queue completion
              </Button>
              <Button size="sm" variant="outline" onClick={() => add({ kind: 'abandon', sessionId })}>
                Queue abandonment
              </Button>
            </div>
          </>
        ))}
    </li>
  );
}

export function GameProgress({ sessions, add, items }: { sessions: Session[]; add: Add; items: ActivityItem[] }) {
  const [tracking, setTracking] = useState<keyof typeof labels>('minute');
  const peers = identityPeers(
    sessions,
    (row) => row.id,
    (row) => [row.state, row.startedAt, row.mode, row.unit, ...row.measures.map(measureLabel)],
  );
  const queued = new Set(items.map((item) => item.reference));
  return (
    <>
      <p className="muted">
        Each playthrough can track minutes and percent independently. Send one change at a time, then reopen Progress.
        Completion is a separate action.
      </p>
      {!sessions.length && <p>No progress sessions found.</p>}
      <ul>
        {sessions.map((session) => (
          <SessionEditor
            key={session.id}
            session={session}
            peers={peers.get(session.id)}
            queued={queued.has(session.id)}
            add={add}
          />
        ))}
      </ul>
      <fieldset className="grid min-w-0 gap-3 border-t pt-3">
        <legend className="font-medium">New playthrough</legend>
        <RadioGroup
          className="flex flex-wrap gap-4"
          aria-label="Track progress in"
          value={tracking}
          onValueChange={setTracking}
        >
          {(['minute', 'percent', 'both'] as const).map((value) => (
            <label className="flex items-center gap-2" key={value}>
              <RadioGroupItem value={value} />
              {labels[value]}
            </label>
          ))}
        </RadioGroup>
        <Button
          className="justify-self-start"
          variant="outline"
          size="sm"
          onClick={() => add({ kind: 'start', units: tracking === 'both' ? ['minute', 'percent'] : [tracking] })}
        >
          Queue new session
        </Button>
      </fieldset>
    </>
  );
}

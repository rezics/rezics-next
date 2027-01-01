import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers } from '@rezics/ui/short-identifier';
import { GameProgress } from './game-progress';
import { Identifier } from './identifier';
import { editionNames } from './library/model/library-model';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useCallback, useRef, useState } from 'react';
import {
  entryStates,
  type ActivityChoice,
  type ActivityItem,
  type ActivityReview,
  type ActivityView,
  type EntryState,
} from '../shared/activity-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import type { CloudProps } from './cloud-props';

const tabs = {
  runs: 'Local runs',
  history: 'Private Footprints',
  library: 'Library status',
  progress: 'Progress',
  rating: 'Global rating',
};

const delivery = {
  queued: 'Saved on this device. Send when ready.',
  denied: 'Access unavailable. Check the connection and device permissions before retrying.',
  uncertain: 'Delivery unconfirmed. Retry uses the same request and cannot duplicate a run.',
  conflict:
    'The game link, online version or supported choices changed. Review the current value, then discard this change to choose again.',
  rejected: 'The service refused this change. Check the linked Subject and available options before starting over.',
};

type Add = (choice: ActivityChoice) => void;

function Choices({ view, add, items }: { view: ActivityReview; add: Add; items: ActivityItem[] }) {
  const [score, setScore] = useState('');
  switch (view.kind) {
    case 'runs': {
      const runs = identityPeers(
        view.runs,
        (row) => row.originId,
        (row) => [row.startedAt, row.endedAt, row.durationSeconds],
      );
      return (
        <>
          <p className="muted">
            This device records completed runs only when local recording is on. All installations and players using this
            profile share the history for this Subject. Queue only your own runs.
          </p>
          <p>Sending shares the Subject ID, run ID, start, end and elapsed seconds privately with your account.</p>
          {!!view.skipped && <p role="alert">Skipped {view.skipped} unreadable local records.</p>}
          {!view.runs.length && <p>No captured runs for this Subject.</p>}
          <ul className="rows">
            {view.runs.map((run) => {
              const queued = items.some((item) => item.key === run.originId);
              return (
                <li key={run.originId} className="row-item row-content">
                  <div className="row-text wrap-anywhere">
                    <strong>
                      {run.startedAt} – {run.endedAt}
                    </strong>
                    <span className="muted">
                      {run.durationSeconds} s{' '}
                      {runs.has(run.originId) && (
                        <Identifier value={run.originId} peers={runs.get(run.originId)} label="Run" />
                      )}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={queued}
                    onClick={() => add({ kind: 'upload', originId: run.originId })}
                  >
                    {queued ? 'Queued' : 'Queue private upload'}
                  </Button>
                </li>
              );
            })}
          </ul>
        </>
      );
    }
    case 'history': {
      const records = identityPeers(
        view.records,
        (row) => row.id,
        (row) => [row.when, row.seconds, row.measurement, row.revision],
      );
      return (
        <>
          <p className="muted">
            Only you can see this online history. Deleting a Footprint leaves local runs and progress intact.
          </p>
          {!view.records.length && <p>No Footprints saved for this Subject.</p>}
          <ul className="rows">
            {view.records.map((record) => (
              <li key={record.id} className="row-item row-content">
                <div className="row-text wrap-anywhere">
                  <strong>
                    {record.when ?? 'Date unknown'} ·{' '}
                    {record.seconds === null ? 'Unknown duration' : record.seconds + ' s'}
                  </strong>
                  <span className="muted">
                    {record.measurement === 'process_elapsed' ? 'Process elapsed' : 'Reported'} · revision{' '}
                    {record.revision}{' '}
                    {records.has(record.id) && (
                      <Identifier value={record.id} peers={records.get(record.id)} label="Footprint" />
                    )}
                  </span>
                </div>
                <Button size="sm" variant="outline" onClick={() => add({ kind: 'retire', id: record.id })}>
                  Queue online deletion
                </Button>
              </li>
            ))}
          </ul>
        </>
      );
    }
    case 'library':
      return (
        <>
          <p>
            {view.entry
              ? 'Current status · ' +
                (entryStates[view.entry.state as EntryState] ?? view.entry.state) +
                ' · revision ' +
                view.entry.revision
              : 'No current Library entry. Choose a status to add this Subject.'}
          </p>
          <div className="actions">
            {(Object.keys(entryStates) as EntryState[]).map((state) => (
              <Button
                key={state}
                size="sm"
                variant="outline"
                disabled={view.entry?.state === state}
                onClick={() => add({ kind: 'library', state })}
              >
                Queue {entryStates[state]}
              </Button>
            ))}
          </div>
        </>
      );
    case 'progress':
      return <GameProgress sessions={view.sessions} add={add} items={items} />;
    case 'rating': {
      const units = Number(score) * 2;
      return (
        <>
          <p>
            How much did you like this work?{' '}
            {view.vote
              ? 'Your rating is ' + view.vote.units / 2 + '/10 · revision ' + view.vote.revision
              : 'No current vote.'}
          </p>
          <p className="muted">A global vote contributes to the public score. Your local journal stays unchanged.</p>
          <div className="actions">
            <Input
              name="global-rating"
              type="number"
              min={0}
              max={10}
              step={0.5}
              className="max-w-40"
              placeholder="0–10"
              aria-label="Global rating out of ten"
              value={score}
              onChange={(event) => setScore(event.currentTarget.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!score || !Number.isInteger(units) || units < 0 || units > 20 || units === view.vote?.units}
              onClick={() => add({ kind: 'rating', units })}
            >
              Queue rating
            </Button>
            {view.vote && (
              <Button size="sm" variant="outline" onClick={() => add({ kind: 'rating', units: null })}>
                Queue vote removal
              </Button>
            )}
          </div>
        </>
      );
    }
  }
}

function Activity({ api, instance, instances, accountId }: CloudProps) {
  const pending = useRemote(useCallback(() => api.pendingActivity(accountId), [api, accountId]));
  const action = useAction();
  const panel = useRef<HTMLElement>(null);
  const [page, setPage] = useState<ActivityReview>();
  const [notice, setNotice] = useState('');
  const subjectId = instance?.subjectId?.toLowerCase();
  const editions = editionNames(instances);
  const linked = new Map(instances.map((game) => [game.id, game]));
  function gameTitle(row: ActivityItem) {
    const game = linked.get(row.instanceId);
    return game && game.subjectId?.toLowerCase() === row.subjectId
      ? [game.name, editions.get(game.id)].filter(Boolean).join(' · ')
      : null;
  }
  const queued = identityPeers(
    pending.data ?? [],
    (row) => row.reference,
    (row) => [row.summary, gameTitle(row), row.status],
  );
  const load = (kind: ActivityView['kind'], after?: string) =>
    void action.run(async () => {
      if (!instance || !subjectId) return;
      setNotice('');
      setPage(undefined);
      setPage(
        await api.reviewActivity(
          accountId,
          instance.id,
          subjectId,
          kind,
          after ? { kind: 'next', review: after } : undefined,
        ),
      );
    });
  const add: Add = (choice) =>
    void action.run(async () => {
      if (!page) return;
      setNotice('');
      pending.accept(await api.queueActivity(accountId, page.review, choice));
      setNotice('Queued locally. Review the change below before sending.');
    });
  const resolve = (item: ActivityItem, mode: 'send' | 'discard') =>
    void action.run(async () => {
      setNotice('');
      const { items, changed } = await api.resolveActivity(accountId, item.key, mode);
      if (!panel.current) return;
      pending.accept(items);
      const remaining = items.find((row) => row.key === item.key);
      setNotice(
        remaining
          ? delivery[remaining.status]
          : mode === 'send'
            ? 'Request acknowledged.'
            : 'Removed from this device’s queue. Any change already delivered remains online.',
      );
      if (!changed || !page || changed.review !== page.review || mode !== 'send') return;
      if (!changed.refresh || !instance || !subjectId || page.kind === 'runs') {
        setPage(undefined);
        return;
      }
      try {
        setPage(
          await api.reviewActivity(accountId, instance.id, subjectId, page.kind, {
            kind: 'refresh',
            review: changed.review,
          }),
        );
      } catch (error) {
        setPage(undefined);
        throw error;
      }
    });
  return (
    <section ref={panel} className="grid min-w-0 gap-3" aria-label="Game activity">
      <h2>Game activity</h2>
      <p className="muted wrap-anywhere">
        Each action is independent. No automatic uploads, progress or votes. Activity never reads your journal notes.
      </p>
      <NativeDisclosure label="Verify activity destination">
        <p>
          Account <Identifier value={accountId} label="Account" full />
        </p>
        {subjectId && (
          <p>
            Game <Identifier value={subjectId} label="Game" full />
          </p>
        )}
      </NativeDisclosure>
      <Failure error={pending.error} retry={pending.reload} />
      <fieldset disabled={action.pending || pending.pending || !!pending.error} className="grid min-w-0 gap-3">
        {subjectId ? (
          <>
            <p className="wrap-anywhere">
              <bdi>{instance?.name}</bdi>
            </p>
            <div className="actions">
              {(Object.keys(tabs) as ActivityView['kind'][]).map((kind) => (
                <Button
                  key={kind}
                  size="sm"
                  variant={page?.kind === kind ? 'secondary' : 'outline'}
                  aria-pressed={page?.kind === kind}
                  onClick={() => load(kind)}
                >
                  {tabs[kind]}
                </Button>
              ))}
            </div>
            {page && (
              <div className="grid min-w-0 gap-3">
                <Choices key={page.kind} view={page} add={add} items={pending.data ?? []} />
                {page.more && (
                  <Button variant="outline" size="sm" onClick={() => load(page.kind, page.review)}>
                    Next page
                  </Button>
                )}
              </div>
            )}
          </>
        ) : (
          <p>Choose a game linked to a REZICS Subject to review activity.</p>
        )}
        <Failure error={action.error} />
        {action.pending || pending.pending ? <Pending>Updating activity…</Pending> : <p role="status">{notice}</p>}
        {!!pending.data?.length && (
          <>
            <h3>Queued for this account ({pending.data.length})</h3>
            <p className="muted">
              Review the Subject and change before sending. Discard cancels future delivery. An interrupted request may
              already have succeeded.
            </p>
            <ul className="rows">
              {pending.data.map((item) => (
                <li key={item.key} className="row-item row-content">
                  <div className="row-text wrap-anywhere">
                    <strong>
                      {item.summary}{' '}
                      {queued.has(item.reference) && (
                        <Identifier value={item.reference} peers={queued.get(item.reference)} label="Activity" />
                      )}
                    </strong>
                    <span>
                      {gameTitle(item) ?? (
                        <>
                          Unlinked game <Identifier value={item.subjectId} label="Catalogue game" />
                        </>
                      )}
                    </span>
                    <NativeDisclosure label="Verify queued change">
                      <p>
                        Game <Identifier value={item.subjectId} full label="Catalogue game" />
                      </p>
                      <p>
                        Activity <Identifier value={item.reference} full label="Activity" />
                      </p>
                    </NativeDisclosure>
                    <span className="muted">{delivery[item.status]}</span>
                  </div>
                  <div className="actions">
                    {item.status !== 'conflict' && item.status !== 'rejected' && (
                      <Button size="sm" onClick={() => resolve(item, 'send')}>
                        {item.status === 'queued' ? 'Send now' : 'Retry'}
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => resolve(item, 'discard')}>
                      Discard
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </fieldset>
    </section>
  );
}

export function CloudPanel(props: CloudProps) {
  return <Activity key={JSON.stringify([props.accountId, props.instance?.id, props.instance?.subjectId])} {...props} />;
}

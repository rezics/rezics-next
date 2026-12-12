import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useCallback, useEffect, useState } from 'react';
import type { AgentAction, AgentReview, AgentState } from '../shared/agent-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import type { CloudProps } from './cloud-props';

const steps: Record<AgentAction, string> = {
  link: 'Link this installation to the selected Subject',
  favorite: 'Add this installation to local Favorites',
  backup: 'Back up its current saves locally',
  library: 'Add to the connected REZICS Library as Planned if absent. Keep any existing entry unchanged.',
};
const states: Record<AgentState, string> = {
  review: 'Waiting for your decision',
  approved: 'Approved. The agent can now apply this plan once.',
  running: 'Applying the approved plan…',
  done: 'Plan complete',
  blocked: 'Paused. Review the remaining steps before allowing a retry.',
  stale: 'The game, collection or Subject changed. Withdraw this offer and review a new match.',
  withdrawn: 'Offer withdrawn',
  expired: 'Offer expired',
};

export function CloudPanel({ api, instance, instances, accountId, openGame }: CloudProps) {
  const [query, setQuery] = useState('');
  const [library, setLibrary] = useState(false);
  const operation = useAction();
  const read = useRemote(useCallback(() => api.readAgentReview(), [api]));
  const offer = read.data?.offer;
  const plan = offer?.plan;
  const target = instances.find((game) => game.id === offer?.instanceId);
  const canApprove = plan?.state === 'review' || plan?.state === 'blocked';
  const poll = !!offer && plan?.state !== 'done' && plan?.state !== 'stale';
  useEffect(() => {
    if (!poll || operation.pending) return;
    const timer = setInterval(read.reload, 2500);
    return () => clearInterval(timer);
  }, [poll, operation.pending, read.reload]);

  function run(action: () => Promise<AgentReview>) {
    void operation.run(async () => {
      try {
        read.accept(await action());
      } catch (error) {
        read.reload();
        throw error;
      }
    });
  }

  return (
    <section className="stack min-w-0" aria-label="Agent review">
      <h2>Agent review</h2>
      <Failure error={read.error} retry={read.reload} />
      {!read.data && read.pending && <Pending>Checking for a plan…</Pending>}
      {read.data &&
        !offer &&
        (instance?.kind === 'visual-novel' ? (
          <>
            <p>
              Search REZICS with a public title or Subject ID. For ten minutes, local agent clients can see the matching
              Subject IDs and propose actions for this installation. You review the plan before anything changes.
            </p>
            <Input
              aria-label="Public visual novel title or Subject ID"
              placeholder="Public title or Subject ID"
              maxLength={120}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={library} onChange={(event) => setLibrary(event.target.checked)} />
              Allow the agent to propose adding the title to my REZICS Library
            </label>
            <div className="actions">
              <Button
                disabled={operation.pending || !query.trim()}
                onClick={() => run(() => api.offerAgentGame(instance.id, query, library))}
              >
                Search and share match IDs
              </Button>
            </div>
          </>
        ) : (
          <p>Select an installed visual novel to offer it to an agent.</p>
        ))}
      {offer && (
        <>
          <div className="section-heading">
            <div className="grid min-w-0 gap-1 wrap-anywhere">
              <strong>
                Offered game · <bdi>{target?.name ?? 'Installation unavailable'}</bdi>
              </strong>
              <span className="muted text-xs">{offer.instanceId}</span>
              <span>Previous Subject · {offer.previous ?? 'None'}</span>
            </div>
            {target && (
              <Button variant="outline" onClick={() => openGame(target.id)}>
                Open offered game
              </Button>
            )}
          </div>
          <p className="muted">Offer ends at {new Date(offer.expiresAt).toLocaleTimeString()}.</p>
          {!plan && (
            <p>
              Ask the agent to run <code>agent-discover</code> and propose a match with <code>agent-plan</code>.
            </p>
          )}
          <ul className="rows" aria-label="Public matches">
            {offer.matches.map(({ id, title }) => (
              <li key={id} className="row-item row-content">
                <div className="row-text wrap-anywhere">
                  <strong>
                    {plan?.subjectId === id && 'Proposed · '}
                    <bdi>{title}</bdi>
                  </strong>
                  <code className="muted select-all text-xs">{id}</code>
                </div>
              </li>
            ))}
          </ul>
          {plan && (
            <>
              <p role="status">{states[plan.state]}</p>
              <code className="select-all text-xs wrap-anywhere">{plan.planId}</code>
              {plan.actions.includes('library') && <p className="wrap-anywhere">REZICS account · {accountId}</p>}
              <ol className="grid gap-1">
                {plan.actions.map((step) => (
                  <li key={step}>
                    {plan.completed.includes(step) ? 'Done' : plan.stoppedAt === step ? 'Current' : 'Pending'} ·{' '}
                    {steps[step]}
                  </li>
                ))}
              </ol>
              {plan.state === 'blocked' && (
                <p>
                  Check the connection, account permissions and game status. Close the game for backups. A retry skips
                  the completed steps.
                </p>
              )}
              {canApprove && (
                <p>
                  Approval lets a local agent call <code>agent-apply</code> for this exact plan. Withdrawing later keeps
                  completed changes.
                </p>
              )}
            </>
          )}
          <div className="actions">
            {plan && canApprove && (
              <Button
                disabled={operation.pending || !target || target.id !== instance?.id}
                onClick={() => run(() => api.approveAgentPlan(plan.reviewId))}
              >
                {plan.state === 'blocked' ? 'Approve retry' : 'Approve plan'}
              </Button>
            )}
            <Button
              variant="outline"
              disabled={operation.pending || plan?.state === 'running'}
              onClick={() => run(() => api.withdrawAgentGame(offer.offerId))}
            >
              {plan?.state === 'done' ? 'Finish' : 'Withdraw offer'}
            </Button>
          </div>
          {canApprove && target?.id !== instance?.id && <p>Select the offered installation above to approve.</p>}
        </>
      )}
      <Failure error={operation.error} />
      {!!read.data?.history.length && (
        <details>
          <summary>Agent activity in this session</summary>
          <ol className="grid gap-2 py-2 text-sm">
            {read.data.history.map((event, index) => (
              <li key={index} className="wrap-anywhere">
                {new Date(event.at).toLocaleTimeString()} · {event.planId.slice(0, 8)} · {states[event.state]} ·{' '}
                {event.completed.length}/{event.actions.length} ({event.actions.join(', ')})
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

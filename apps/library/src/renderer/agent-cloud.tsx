import { DisclosureSection, NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers } from '@rezics/ui/short-identifier';
import { LocationChanges } from '../plugins/local-game-settings';
import { VisualNovelSubjectPicker } from '../plugins/visual-novel/import';
import { Identifier } from './identifier';
import { editionNames } from './library/model/library-model';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Suspense, useCallback, useEffect, useState } from 'react';
import type { AgentAction, AgentReview, AgentState } from '../shared/agent-cloud';
import { Failure, Pending, useAction, useRemote } from './actions';
import type { CloudProps } from './cloud-props';

const steps: Record<AgentAction, string> = {
  repair: 'Save these locations for this installation',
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
  stale: 'This plan needs a new review. Withdraw the offer and check the current details.',
  withdrawn: 'Offer withdrawn',
  expired: 'Offer expired',
};

export function CloudPanel({ api, instance, instances, accountId, openGame, overlaySession }: CloudProps) {
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState<string>();
  const [library, setLibrary] = useState(false);
  const operation = useAction();
  const read = useRemote(useCallback(() => api.readAgentReview(), [api]));
  const offer = read.data?.offer;
  const plan = offer?.plan;
  const overlay = offer?.available.includes('overlay');
  const target = instances.find((game) => game.id === offer?.instanceId);
  const edition = target ? editionNames(instances).get(target.id) : undefined;
  const peers = identityPeers(
    offer?.matches ?? [],
    (row) => row.id,
    (row) => [row.title],
  );
  const previous = offer?.matches.find((row) => row.id === offer.previous);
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
      {read.data && !offer && instance && overlaySession && (
        <div className="grid gap-2">
          <p>
            Let local agents read Overlay status and recovery advice for the game session started at{' '}
            {new Date(overlaySession.startedAt).toLocaleTimeString()}. Access lasts up to ten minutes and ends with this
            session. Agents can’t change settings or open Overlay.
          </p>
          <Button
            className="justify-self-start"
            variant="outline"
            disabled={operation.pending}
            onClick={() => run(() => api.offerAgentOverlay(instance.id, overlaySession.sessionId))}
          >
            Share Overlay status
          </Button>
        </div>
      )}
      {read.data &&
        !offer &&
        (instance?.kind === 'visual-novel' ? (
          <>
            <p>
              Share up to eight visual novel matches or choose one game. Local agents can see the shared game IDs for
              ten minutes and propose actions for this installation. You review the plan before anything changes.
            </p>
            {choice === undefined ? (
              <Input
                aria-label="Visual novel title or any REZICS game ID"
                placeholder="Visual novel title or any game ID"
                maxLength={120}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            ) : (
              <Suspense fallback={<Pending>Loading REZICS search…</Pending>}>
                <VisualNovelSubjectPicker
                  api={api}
                  subjectId={choice}
                  detectedTitle={query}
                  change={setChoice}
                  disabled={operation.pending}
                  offer
                />
              </Suspense>
            )}
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={library} onChange={(event) => setLibrary(event.target.checked)} />
              Allow the agent to propose adding the title to my REZICS Library
            </label>
            <div className="actions">
              <Button
                disabled={operation.pending || !(choice ?? query).trim()}
                onClick={() => run(() => api.offerAgentGame(instance.id, choice ?? query, library))}
              >
                {choice === undefined ? 'Search and share match IDs' : 'Share selected ID'}
              </Button>
              <Button
                variant="outline"
                disabled={operation.pending}
                onClick={() => setChoice(choice === undefined ? '' : undefined)}
              >
                {choice === undefined ? 'Choose one match' : 'Back to search and share'}
              </Button>
            </div>
          </>
        ) : instance?.kind === 'local' && !instance.openSource && !overlaySession ? (
          <p>To offer a repair, open the game’s Settings, choose a new program and select Review locations.</p>
        ) : !overlaySession ? (
          <p>Select a visual novel to propose a match or a running game to share its Overlay status.</p>
        ) : null)}
      {offer && (
        <>
          <div className="section-heading">
            <div className="grid min-w-0 gap-1 wrap-anywhere">
              <strong>
                Offered game · <bdi>{target?.name ?? 'Installation unavailable'}</bdi>
              </strong>
              {edition && <span className="muted">{edition}</span>}
              {!target && <Identifier value={offer.instanceId} label="Installation" />}
              {!!offer.matches.length && (
                <span>
                  Previous link ·{' '}
                  {previous?.title ??
                    (offer.previous ? <Identifier value={offer.previous} label="Previous link" /> : 'None')}{' '}
                  {previous && peers.has(previous.id) && (
                    <Identifier value={previous.id} peers={peers.get(previous.id)} label="Previous link" />
                  )}
                </span>
              )}
            </div>
            {target && (
              <Button variant="outline" onClick={() => openGame(target.id)}>
                Open offered game
              </Button>
            )}
          </div>
          <p className="muted">Offer ends at {new Date(offer.expiresAt).toLocaleTimeString()}.</p>
          {overlay ? (
            <p role="status">
              Sharing only this session’s Overlay status. Ask the agent to use <code>agent-discover</code> and{' '}
              <code>agent-overlay</code>.
            </p>
          ) : !plan ? (
            <p>
              Ask the agent to run <code>agent-discover</code> and propose {offer.repair ? 'this repair' : 'a match'}{' '}
              with <code>agent-plan</code>.
            </p>
          ) : null}
          {offer.repair && <LocationChanges {...offer.repair} instanceId={offer.instanceId} />}
          {!!offer.matches.length && (
            <ul className="rows" aria-label="Public matches">
              {offer.matches.map(({ id, title }) => (
                <li key={id} className="row-item row-content">
                  <div className="row-text wrap-anywhere">
                    <strong>
                      {plan?.subjectId === id && 'Proposed · '}
                      <bdi>{title}</bdi>
                    </strong>
                    {(offer.matches.length === 1 || peers.has(id)) && (
                      <Identifier value={id} peers={peers.get(id)} full={offer.matches.length === 1} label="Match" />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {plan && (
            <>
              <p role="status">{states[plan.state]}</p>
              <NativeDisclosure label="Verify plan and destination">
                <p>
                  Plan <Identifier value={plan.planId} full label="Plan" />
                </p>
                <p>
                  Installation <Identifier value={offer.instanceId} full label="Installation" />
                </p>
                {plan.subjectId && (
                  <p>
                    Proposed game <Identifier value={plan.subjectId} full label="Proposed game" />
                  </p>
                )}
                {offer.previous && (
                  <p>
                    Previous game <Identifier value={offer.previous} full label="Previous game" />
                  </p>
                )}
                {plan.actions.includes('library') && (
                  <p>
                    Account <Identifier value={accountId} full label="Account" />
                  </p>
                )}
              </NativeDisclosure>
              <ol className="grid gap-1">
                {plan.actions.map((step) => (
                  <li key={step}>
                    {plan.completed.includes(step) ? 'Done' : plan.stoppedAt === step ? 'Current' : 'Pending'} ·{' '}
                    {steps[step]}
                  </li>
                ))}
              </ol>
              {offer.repair && plan.state === 'stale' && (
                <p>Close the game and check the program and folders in Settings before offering the repair again.</p>
              )}
              {offer.repair && plan.state === 'done' && (
                <p>Locations saved. Check the game’s save history before playing.</p>
              )}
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
              {overlay ? 'Stop sharing' : plan?.state === 'done' ? 'Finish' : 'Withdraw offer'}
            </Button>
          </div>
          {canApprove && target?.id !== instance?.id && <p>Select the offered installation above to approve.</p>}
        </>
      )}
      <Failure error={operation.error} />
      {!!read.data?.history.length && (
        <DisclosureSection label="Agent activity in this session">
          <ol className="grid gap-2 py-2 text-sm">
            {read.data.history.map((event, index) => (
              <li key={index} className="wrap-anywhere">
                {new Date(event.at).toLocaleTimeString()} ·{' '}
                <Identifier value={event.planId} peers={read.data?.history.map((row) => row.planId)} label="Plan" /> ·{' '}
                {states[event.state]} · {event.completed.length}/{event.actions.length} ({event.actions.join(', ')})
              </li>
            ))}
          </ol>
        </DisclosureSection>
      )}
    </section>
  );
}

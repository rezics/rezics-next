import { archiveOccurrences } from '@rezics/conversation-export';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { GitCompare, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import { browserSessionOwner, type BrowserSessionOwnerSnapshot } from '../session/browser-state';
import { readDraft, type Failure, type Outcome } from './actions';
import { archiveAnswer, type ArchiveAnswer, type PickedTurn } from './archive-answer';
import { ComparisonReadings } from './archive-comparison';
import { archiveExcerpt, type ArchiveFocus } from './archive-occurrence';
import { pickLabel, pickNumber } from './archive-picks';
import { failure, help, Loading, row } from './common';

export type DraftPick = PickedTurn & {
  search: symbol;
  title: string;
  phrase: string;
  draftId: string;
  revisionId: string;
  focus: Required<ArchiveFocus>;
  hit: number;
  occurrence: number;
  total: number;
};

function count(pick: DraftPick) {
  return m.editor_workbench_match_count({ current: String(pick.occurrence + 1), total: String(pick.total) });
}
export function choiceLabel(pick: DraftPick) {
  return pickLabel(pick) + (pick.total > 1 ? ' · ' + count(pick) : '');
}

export type MatchExcerpt = ReturnType<typeof archiveExcerpt>;
type Reading = ArchiveAnswer & { excerptAtMatch: MatchExcerpt };
async function recheck(accountId: string, pick: DraftPick, signal: AbortSignal): Promise<Outcome<Reading>> {
  try {
    const result = await readDraft({ data: { accountId, id: pick.draftId }, signal });
    if (!result.ok) return result;
    const { id, revisionId, conversation } = result.value;
    const message = conversation.messages[pick.turn];
    const { passage } = pick.focus;
    if (signal.aborted || id !== pick.draftId || revisionId !== pick.revisionId || message?.id !== pick.focus.id)
      return { ok: false, reason: 'stale' };
    const matches = archiveOccurrences(message, pick.phrase);
    if (
      !matches ||
      matches.length !== passage.length ||
      matches.offsets.length !== pick.total ||
      matches.offsets[pick.occurrence] !== passage.start
    )
      return { ok: false, reason: 'stale' };
    return {
      ok: true,
      value: {
        ...archiveAnswer({ conversation, media: 0, warnings: [] }, pick.turn),
        excerptAtMatch: archiveExcerpt(matches.text, passage.start, passage.length),
      },
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

type Problem = { pick: DraftPick; reason: Failure };
type Review = { picks: DraftPick[]; answers?: [Reading, Reading]; problems?: Problem[] };

export function RemoveChoice({ pick, remove, paired }: { pick: DraftPick; remove: () => void; paired?: boolean }) {
  const label = choiceLabel(pick) + ' · ' + pick.title + ' · “' + pick.phrase + '”';
  return (
    <Button
      type="button"
      className={
        'ui-control min-w-0 max-w-full shrink' +
        (paired ? ' max-sm:h-auto max-sm:w-full max-sm:justify-between max-sm:px-3 max-sm:py-1.5' : '')
      }
      variant="secondary"
      aria-label={m.library_copy_compare_remove() + ' · ' + label}
      title={label}
      onClick={remove}
    >
      <span className={'flex min-w-0 gap-x-1.5' + (paired ? ' max-sm:flex-col max-sm:items-start' : '')}>
        <span className="max-w-full truncate">
          {pickNumber(pick)} · #{pick.turn + 1}
          {pick.total > 1 && ' · ' + (pick.occurrence + 1) + '/' + pick.total}
        </span>
        <bdi className="min-w-0 max-w-36 truncate max-sm:max-w-full">“{pick.phrase}”</bdi>
      </span>
      <X aria-hidden />
    </Button>
  );
}

export function DraftChoices({
  accountId,
  owner,
  picks,
  remove,
  returnTo,
  invalidate,
}: {
  accountId: string;
  owner: BrowserSessionOwnerSnapshot;
  picks: DraftPick[];
  remove: (pick: DraftPick) => void;
  returnTo: (pick: DraftPick, excerpt?: MatchExcerpt) => void;
  invalidate: (problem: Problem) => void;
}) {
  const [review, show] = useState<Review>();
  const [open, setOpen] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const destination = useRef<{ pick: DraftPick; excerpt?: MatchExcerpt } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreTrigger = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (picks.length === 2) trigger.current?.focus({ preventScroll: true });
  }, [picks.length]);
  async function compare() {
    if (
      controller.current ||
      picks.length !== 2 ||
      picks[0]!.draftId === picks[1]!.draftId ||
      owner !== browserSessionOwner.getSnapshot()
    )
      return;
    const { signal } = (controller.current = new AbortController());
    destination.current = null;
    show({ picks });
    setOpen(true);
    const current = () => !signal.aborted && owner === browserSessionOwner.getSnapshot();
    async function read(pick: DraftPick) {
      const result = await recheck(accountId, pick, signal);
      if (!current()) return;
      if (result.ok) return result.value;
      // Retire the old finder body even if the other read is still pending.
      const problem = { pick, reason: result.reason };
      destination.current ??= { pick };
      invalidate(problem);
      show((previous) => ({ picks, problems: [...(previous?.problems ?? []), problem] }));
    }
    const [a, b] = await Promise.all([read(picks[0]!), read(picks[1]!)]);
    if (current() && a && b) show({ picks, answers: [a, b] });
  }
  function close() {
    controller.current?.abort();
    // The dialog may resolve focus after its completion callback releases the excerpt.
    restoreTrigger.current = !destination.current;
    setOpen(false);
  }
  return (
    <>
      {!!picks.length && (
        <div
          className={
            'sticky top-[var(--shell-header-height,0px)] z-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-background py-2' +
            (picks.length === 2 ? ' max-sm:grid max-sm:grid-cols-2 max-sm:gap-2' : '')
          }
        >
          {picks.map((pick) => (
            <RemoveChoice paired={picks.length === 2} key={pick.draftId} pick={pick} remove={() => remove(pick)} />
          ))}
          {picks.length === 1 ? (
            <p role="status" className={help}>
              {m.conversation_lookup_choose()}
            </p>
          ) : (
            <Button className="max-sm:col-span-2" type="button" ref={trigger} onClick={compare}>
              <GitCompare aria-hidden />
              {m.conversation_lookup_compare()}
            </Button>
          )}
        </div>
      )}
      {review && (
        <ResponsiveDialog
          open={open}
          title={m.conversation_lookup_compare()}
          description={review.picks.map(choiceLabel).join(' ↔ ')}
          className="sm:max-w-[min(62rem,calc(100%-3rem))]"
          closeLabel={m.conversation_close()}
          onOpenChange={(visible) => {
            if (!visible) close();
          }}
          finalFocus={() => (restoreTrigger.current ? (trigger.current ?? false) : false)}
          onOpenChangeComplete={(visible) => {
            if (visible) return;
            controller.current = null;
            show(undefined);
            if (destination.current) returnTo(destination.current.pick, destination.current.excerpt);
            destination.current = null;
          }}
        >
          <div className="grid min-w-0 gap-4 wrap-anywhere">
            {review.answers ? (
              <ComparisonReadings
                answers={review.answers}
                picks={review.picks}
                details={(pick, answer) => {
                  const excerpt = answer.excerptAtMatch;
                  return (
                    <>
                      <div className={row + ' text-sm'}>
                        <ResourceIdentifier
                          value={pick.draftId}
                          label={m.studio_workspace_private_draft()}
                          peers={review.picks.map((item) => item.draftId)}
                        />
                        <span className="inline-flex items-center gap-2">
                          {m.exact_revision_id()}{' '}
                          <ResourceIdentifier
                            value={pick.revisionId}
                            label={m.exact_revision_id()}
                            peers={review.picks.map((item) => item.revisionId)}
                          />
                        </span>
                      </div>
                      <p className={help}>
                        {pick.total > 1 && count(pick) + ' · '}
                        <bdi>
                          {excerpt.before}
                          <strong className="text-foreground">{excerpt.match}</strong>
                          {excerpt.after}
                        </bdi>
                      </p>
                    </>
                  );
                }}
                actions={(pick, answer) => (
                  <Button
                    type="button"
                    className="ui-control justify-self-start"
                    variant="outline"
                    onClick={() => {
                      destination.current = { pick, excerpt: answer.excerptAtMatch };
                      close();
                    }}
                  >
                    {m.conversation_pair_return()} · {pickNumber(pick)}
                  </Button>
                )}
              />
            ) : (
              <>
                {review.problems ? (
                  review.problems.map(({ pick, reason }) => (
                    <p role="alert" key={pick.draftId}>
                      {choiceLabel(pick)} · {failure(reason)}
                    </p>
                  ))
                ) : (
                  <Loading />
                )}
                <Button type="button" className="justify-self-start" onClick={close}>
                  {review.problems ? m.contribute_back() : m.action_cancel()}
                </Button>
              </>
            )}
          </div>
        </ResponsiveDialog>
      )}
    </>
  );
}

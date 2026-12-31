import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import {
  useContext,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type Ref,
} from 'react';
import { HandoffExchange } from '../../ai/handoff';
import { m } from '../../paraglide/messages.js';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from '../../threads/authoring-departure';
import { selectionIdentity } from '../selection-identity';
import { checkInventory, type Source } from '../shelf/inventory/check';
import { PersonalShelfOrigin } from '../shelf/personal-shelf-origin';
import type { ShelfMutationLease } from '../shelf/shelf-rows';
import type { SelectedCorrection } from './controller';
import { correctionIssues } from './contract';
import { correctionOperations, CorrectionReview, openCorrection } from './view';
import { PriorityFields, PriorityRows } from './priority-fields';
import {
  canShareTarget,
  priorityChanges,
  priorityContext,
  priorityLimit,
  stagePriorities,
  type PriorityDraft,
} from './priorities';

type Visit = {
  source: Source;
  current: () => boolean;
  lease: ShelfMutationLease;
  refreshEntries: () => Promise<void>;
  check?: typeof checkInventory;
  prepare?: typeof openCorrection;
};

const action = 'ui-control h-auto max-w-full whitespace-normal';

// Keep the dialog independent of the selection bar's replaceable mobile menu.
export function useShelfAssistant(
  source: Source | null,
  lease: ShelfMutationLease,
  refreshEntries?: () => Promise<void>,
) {
  const origin = useContext(PersonalShelfOrigin);
  const [visit, setVisit] = useState<Visit | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (!visit) return;
    if (!source || !visit.current()) {
      setVisit(null);
      return;
    }
    return origin?.watch(() => {
      if (!visit.current()) setVisit(null);
    });
  }, [origin, source, visit]);
  if (!origin || !source?.targets.length || !refreshEntries) return null;
  return {
    action: (
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className={action}
        aria-haspopup="dialog"
        disabled={!!visit || !source.current()}
        onClick={() => {
          const admitted = origin.capture(...correctionOperations);
          const current = () => admitted() && origin.viewer() === source.viewer;
          if (source.current() && current()) setVisit({ source, current, lease, refreshEntries });
        }}
      >
        {m.ai_handoff_library_title()}
      </Button>
    ),
    dialog: (
      <PriorityDialog
        visit={visit?.current() ? visit : null}
        close={() => setVisit(null)}
        finalFocus={() => trigger.current ?? false}
      />
    ),
  };
}

export function PriorityDialog({
  visit,
  close,
  finalFocus,
}: {
  visit: Visit | null;
  close: () => void;
  finalFocus: () => HTMLElement | false;
}) {
  const dismiss = useRef<() => void>(null);
  return (
    <AuthoringDepartureBoundary sessionBound={false}>
      <ResponsiveDialog
        open={!!visit}
        onOpenChange={(open) => {
          if (!open) (dismiss.current ?? close)();
        }}
        finalFocus={finalFocus}
        title={m.ai_handoff_library_title()}
        description={m.ai_handoff_library_description()}
        className="gap-3 sm:max-w-xl"
        closeLabel={m.library_loans_close()}
      >
        {visit && <PriorityVisit {...visit} dismiss={dismiss} close={close} />}
      </ResponsiveDialog>
    </AuthoringDepartureBoundary>
  );
}

function PriorityVisit({
  source,
  current,
  lease,
  refreshEntries,
  check = checkInventory,
  prepare = openCorrection,
  close,
  dismiss,
}: Visit & { close: () => void; dismiss: Ref<() => void> }) {
  const [step, show] = useState<'choose' | 'request' | 'edit'>('choose');
  const [selected, choose] = useState(() =>
    source.targets.length <= priorityLimit ? source.targets.filter(canShareTarget) : [],
  );
  const [drafts, edit] = useState<PriorityDraft[]>([]);
  const [controller, setController] = useState<SelectedCorrection>();
  const confirmationReceived = useRef(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState('');
  const heading = useRef<HTMLParagraphElement>(null);
  const alive = useRef(true);
  const task = useRef<AbortController | null>(null);
  const live = () => alive.current && current();
  const valid = () => live() && source.current() && !lease.current;
  const changes = priorityChanges(selected, drafts);
  const invalid = drafts.filter((draft) => {
    const issues = correctionIssues(draft);
    return issues.note || issues.priority;
  });
  const works = source.targets.map(({ entry, inventory, title, context }) => ({
    subjectId: entry.subjectId,
    title: inventory?.title || title,
    edition: inventory?.edition,
    context,
  }));
  const identity = selectionIdentity(works);
  const work = (subjectId: string) => {
    const item = works.find((entry) => entry.subjectId === subjectId);
    return (
      <span className="min-w-0">
        {identity(item ?? { subjectId, title: '' })}
        {item?.edition && <bdi className="block font-normal text-muted-foreground">{item.edition}</bdi>}
      </span>
    );
  };

  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      task.current?.abort();
    };
  }, []);
  useLayoutEffect(() => () => controller?.retire(), [controller]);
  useLayoutEffect(() => {
    if (!controller) heading.current?.focus();
  }, [step, controller]);
  useLayoutEffect(() => {
    if (notice) heading.current?.focus();
  }, [notice]);

  function leave() {
    if (!alive.current) return;
    alive.current = false;
    task.current?.abort();
    controller?.retire();
    close();
    // A new shelf read retires this origin. Keep the native review available through the last confirmation.
    if (controller && current()) void refreshEntries();
  }
  const blocked = () => {
    const state = controller?.snapshot();
    return !!state?.busy || (!!state?.command && state.command.kind !== 'create');
  };
  const state = useSyncExternalStore(
    controller?.subscribe ?? (() => () => {}),
    controller?.snapshot ?? (() => null),
    controller?.snapshot ?? (() => null),
  );
  const departure = useAuthoringDeparture(
    () =>
      live() &&
      !!drafts.length &&
      (!controller || controller.snapshot().page?.state === 'open') &&
      !controller?.snapshot().cancellation,
    blocked,
    JSON.stringify([drafts, state?.page?.epoch, state?.command]),
    leave,
    leave,
    undefined,
    {
      title: m.library_annotation_leave_title(),
      unsaved: m.library_selected_correction_departure(),
      pending: m.library_annotation_unresolved_departure(),
      discardTitle: m.ai_handoff_library_discard_title(),
      discardUnsaved: m.ai_handoff_library_discard_unsaved(),
      discardAction: m.ai_handoff_library_discard_action(),
    },
  );
  function cancel() {
    if (!blocked()) departure.requestDiscard(leave);
  }
  useImperativeHandle(dismiss, () => cancel);

  async function verify(next: 'request' | 'native') {
    const targets = next === 'native' ? changes?.selected : selected;
    if (!valid() || task.current || !targets?.length || targets.length > priorityLimit) return;
    const job = new AbortController();
    task.current = job;
    setNotice('');
    setChecking(true);
    const active = () => !job.signal.aborted && valid();
    const retry = m.ai_handoff_library_verify_error();
    try {
      const missing = await check({ ...source, targets, current: active }, ['edition'], job.signal);
      if (!active()) return;
      if (!missing) return setNotice(retry);
      if (missing.length) {
        const rows = selected.flatMap(({ entry }, index) => (missing.includes(entry.subjectId) ? [index + 1] : []));
        const changed = { rows: rows.join(', ') };
        return setNotice(
          next === 'request' && drafts.length
            ? m.ai_handoff_library_changed_request(changed)
            : m.ai_handoff_library_changed(changed),
        );
      }
      if (next === 'request') return show('request');
      const review = await prepare(source.viewer, live, async () => {
        confirmationReceived.current = true;
      });
      if (!active() || !changes) return;
      if (!review) return setNotice(retry);
      setController(review);
      await review.create(changes.items);
    } catch {
      if (active()) setNotice(retry);
    } finally {
      if (!job.signal.aborted && live()) {
        task.current = null;
        setChecking(false);
      }
    }
  }

  if (!controller && !valid()) {
    return (
      <>
        <p role="alert">{m.ai_handoff_library_stale()}</p>
        <Button type="button" className={action} onClick={leave}>
          {m.library_selected_correction_return()}
        </Button>
      </>
    );
  }

  function summary() {
    if (notice) return notice;
    if (checking) return m.ai_handoff_library_checking();
    const count = selected.length;
    const total = source.targets.length;
    if (step === 'choose') {
      const included = { count, total, limit: priorityLimit };
      return total === 1 ? m.ai_handoff_library_included_one(included) : m.ai_handoff_library_included(included);
    }
    if (step === 'request')
      return count === 1 ? m.ai_handoff_library_share_one({ count }) : m.ai_handoff_library_share({ count });
    const suggestions = { count: drafts.length, total: count };
    return count === 1
      ? m.ai_handoff_library_suggestions_one(suggestions)
      : m.ai_handoff_library_suggestions(suggestions);
  }

  return (
    <div className="grid min-w-0 gap-3 text-sm wrap-anywhere">
      {controller ? (
        <>
          <CorrectionReview controller={controller} lease={lease} work={work} />
          {!confirmationReceived.current &&
            !blocked() &&
            (!state?.page || state.cancellation?.state === 'cancelled') && (
              <Button
                type="button"
                className={action + ' justify-self-start'}
                onClick={() => {
                  if (!valid() || blocked() || confirmationReceived.current) return;
                  controller.retire();
                  setController(undefined);
                }}
              >
                {m.ai_handoff_library_back()}
              </Button>
            )}
        </>
      ) : (
        <>
          <p ref={heading} tabIndex={-1} className="font-medium" role={notice ? 'alert' : 'status'}>
            {summary()}
          </p>
          {step === 'choose' && (
            <>
              <PriorityRows
                rows={source.targets}
                disabled={checking}
                render={(target) => {
                  const number = selected.indexOf(target) + 1;
                  const included = number > 0;
                  const available = canShareTarget(target);
                  const { subjectId } = target.entry;
                  return (
                    <div className="flex min-w-0 items-start gap-2">
                      <Checkbox
                        className="mt-1"
                        aria-label={m.ai_handoff_library_include({
                          entry: [number || '', target.title, target.inventory?.edition].filter(Boolean).join(' · '),
                        })}
                        checked={included}
                        disabled={checking || !available || (!included && selected.length >= priorityLimit)}
                        onCheckedChange={(yes) => {
                          setNotice('');
                          choose(source.targets.filter((row) => (row === target ? !!yes : selected.includes(row))));
                        }}
                      />
                      <span className="min-w-4 text-muted-foreground tabular-nums">{number || null}</span>
                      <div className="min-w-0">
                        {work(subjectId)}
                        {!available && <p>{m.library_subject_unavailable()}</p>}
                      </div>
                    </div>
                  );
                }}
              />
              <Button
                type="button"
                className={action + ' justify-self-start'}
                disabled={checking || !selected.length}
                onClick={() => void verify('request')}
              >
                {m.ai_handoff_library_check()}
              </Button>
            </>
          )}
          {step === 'request' && (
            <>
              <p className="text-muted-foreground">
                {drafts.length > 0 ? m.ai_handoff_library_privacy_again() : m.ai_handoff_library_privacy()}
              </p>
              <HandoffExchange
                context={priorityContext(selected, drafts)}
                current={valid}
                onReview={(proposal) => {
                  if (proposal.kind !== 'library' || !valid()) return;
                  edit(stagePriorities(drafts, proposal));
                  show('edit');
                }}
              />
              <Button
                type="button"
                className={action + ' justify-self-start'}
                variant="outline"
                onClick={() => show(drafts.length ? 'edit' : 'choose')}
              >
                {drafts.length ? m.ai_handoff_library_back() : m.ai_handoff_library_change_selection()}
              </Button>
            </>
          )}
          {step === 'edit' && (
            <>
              <p className="text-muted-foreground">{m.ai_handoff_library_choose_fields()}</p>
              <PriorityRows
                rows={drafts}
                disabled={checking}
                render={(draft) => (
                  <PriorityFields
                    draft={draft}
                    work={work(selected[draft.number - 1]!.entry.subjectId)}
                    disabled={checking}
                    change={(next) => {
                      setNotice('');
                      edit(drafts.map((old) => (old === draft ? next : old)));
                    }}
                  />
                )}
              />
              {invalid.length > 0 && (
                <p role="alert" className="text-destructive">
                  {m.ai_handoff_library_invalid({ rows: invalid.map((row) => row.number).join(', ') })}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  className={action}
                  disabled={checking || !changes}
                  onClick={() => void verify('native')}
                >
                  {m.ai_handoff_library_review({
                    count: drafts.filter((draft) => draft.note === 'set' || draft.priority === 'set').length,
                  })}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className={action}
                  disabled={checking || !!invalid.length}
                  onClick={() => void verify('request')}
                >
                  {m.ai_handoff_again()}
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {controller && (
        <Button
          type="button"
          variant="outline"
          className={action + ' justify-self-start'}
          onClick={cancel}
          disabled={blocked()}
        >
          {m.library_selected_correction_return()}
        </Button>
      )}
    </div>
  );
}

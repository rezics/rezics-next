import type { ReadingDestination } from '@rezics/operations/resource';
import { ContinuePlan, continuationTargets } from './continue';
import { ChangeEdition } from './change-edition';
import { Button } from '@rezics/ui/shadcn/button';
import { BookmarkCheck, Check, SkipForward, X } from 'lucide-react';
import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import type { CollectionAdmission } from '../reader/collection-current-admission';
import type { CollectionReadMember } from '../reader/collection-member-details';
import type { EditableCollectionPage } from '../reader/collection-load';
import { ChapterDestination } from './destination';
import { markStep, replaceStep } from './commands';
import type { Choice } from './contract';
import { planCopy } from './copy';

type Dispatch = {
  current: string | null;
  viewer: string;
  busy: boolean;
  revision: number;
  change: (id: string, choice: Choice | ReadingDestination) => void;
};
const Plan = createContext<Dispatch | null>(null);

export function EditReadingStep({ member }: { member: CollectionReadMember }) {
  const action = useContext(Plan);
  if (!action || !member.subject || !member.destination || !member.id) return null;
  const id = member.id;
  return (
    <ChangeEdition
      key={action.revision}
      subjectId={member.subjectId ?? member.subject.id}
      viewer={action.viewer}
      source={member.destination}
      busy={action.busy}
      replace={(target) => action.change(id, target)}
    />
  );
}

export function ReadingStep({ member }: { member: CollectionReadMember }) {
  const action = useContext(Plan);
  const copy = planCopy[getLocale()];
  if (!member.destination || !member.subject) return null;
  const id = member.id;
  const current = action?.current === id;
  const status = current
    ? copy.active
    : member.readingChoice === 'done'
      ? copy.done
      : member.readingChoice === 'skip'
        ? copy.skipped
        : undefined;
  return (
    <div className="min-w-0 text-sm">
      <ChapterDestination subjectId={member.subjectId ?? member.subject.id} destination={member.destination} />
      {action && id && (
        <div className="flex flex-wrap items-center gap-x-1">
          {status && (
            <span role="status" className="me-2 font-medium">
              {status}
            </span>
          )}
          {!current && member.destination.state === 'available' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm"
              disabled={action.busy}
              onClick={() => action.change(id, 'current')}
            >
              <BookmarkCheck aria-hidden />
              {copy.current}
            </Button>
          )}
          {member.readingChoice !== 'done' && member.destination.state === 'available' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm"
              disabled={action.busy}
              onClick={() => action.change(id, 'done')}
            >
              <Check aria-hidden />
              {copy.done}
            </Button>
          )}
          {member.readingChoice !== 'skip' && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm"
              disabled={action.busy}
              onClick={() => action.change(id, 'skip')}
            >
              <SkipForward aria-hidden />
              {copy.skip}
            </Button>
          )}
          {status && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ui-control-sm"
              disabled={action.busy}
              aria-label={m.library_progress_address_clear()}
              onClick={() => action.change(id, 'clear')}
            >
              <X aria-hidden />
              <span className="hidden sm:inline">{m.library_progress_address_clear()}</span>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function PrivateReading({
  page,
  viewer,
  admission,
  allowed,
  reload,
  children,
}: {
  page: EditableCollectionPage;
  viewer: string | null;
  admission: CollectionAdmission;
  allowed: () => boolean;
  reload: () => Promise<EditableCollectionPage | undefined>;
  children: ReactNode;
}) {
  const copy = planCopy[getLocale()];
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const command = useRef<{ address: string; key: string } | null>(null);
  const active = useRef(false);
  const summary = useRef<HTMLDivElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const reading = page.reading;
  if (!reading || page.visibility !== 'private' || !viewer || !allowed()) return children;
  const current = reading.currentMemberId;
  const point = page.members.find((row) => row.id === current) ?? page.currentStep;
  const position = page.members.findIndex((row) => row.id === current);
  const targets =
    current &&
    point?.id === current &&
    point.subject &&
    point.destination?.state === 'available' &&
    !point.destination.originUnavailable &&
    !page.filteredMembers
      ? continuationTargets(page.members, current)
      : null;
  async function run(memberId?: string, choice?: Choice | ReadingDestination, continueAtMemberId?: string) {
    const csrf = admission.csrf('collection_member.update');
    if (!viewer || !csrf || !reading || active.current || !allowed()) return;
    if (
      continueAtMemberId &&
      (memberId !== current || choice !== 'done' || !targets?.some((row) => row.value === continueAtMemberId))
    )
      return;
    active.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      if (memberId && choice) {
        const member = page.members.find((item) => item.id === memberId);
        if (typeof choice !== 'string' && (!member?.destination || !member.subject)) return;
        const data = { collectionId: page.id, revision: page.revision, memberId, viewer };
        const address = JSON.stringify([data, reading.revision, choice, continueAtMemberId]);
        if (command.current?.address !== address) command.current = { address, key: crypto.randomUUID() };
        const headers = { 'X-CSRF-Token': csrf };
        const idempotencyKey = command.current.key;
        const result =
          typeof choice === 'string'
            ? await markStep({
                data: {
                  ...data,
                  idempotencyKey,
                  readingRevision: reading.revision,
                  choice,
                  ...(continueAtMemberId ? { continueAtMemberId } : {}),
                },
                headers,
              })
            : await replaceStep({
                data: { ...data, idempotencyKey, note: member?.note ?? null, destination: choice },
                headers,
              });
        if (!admission.observed() || !allowed()) return;
        if (!result.ok) {
          setFailure(
            result.reason === 'unavailable'
              ? copy.unknown
              : result.reason === 'forbidden' || result.reason === 'unauthorized'
                ? copy.blocked
                : copy.changed,
          );
          return;
        }
      }
      const next = await reload();
      if (
        admission.retained() &&
        (!next?.reading ||
          (typeof choice === 'string' && next.reading.revision <= reading.revision) ||
          (continueAtMemberId && next.reading.currentMemberId !== continueAtMemberId) ||
          (typeof choice === 'object' && next.revision <= page.revision))
      )
        setFailure(copy.changed);
    } catch {
      if (admission.retained()) setFailure(copy.unknown);
    } finally {
      active.current = false;
      if (admission.retained()) {
        setBusy(false);
        if (continueAtMemberId || !memberId)
          requestAnimationFrame(() => {
            if (document.activeElement === document.body) (alert.current ?? summary.current)?.focus();
          });
      }
    }
  }
  return (
    <Plan.Provider value={{ current, viewer, revision: page.revision, busy, change: run }}>
      {current && (
        <div ref={summary} tabIndex={-1} className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-b pb-2">
          <span className="text-sm font-medium">
            {copy.active}
            {position >= 0 && <> · {m.library_collection_position_on_page({ position: position + 1 })}</>}
          </span>
          {point?.destination && point.subject ? (
            <ChapterDestination destination={point.destination} subjectId={point.subjectId ?? point.subject.id} />
          ) : (
            <p className="text-sm text-muted-foreground">{copy.missing}</p>
          )}
          <Button
            type="button"
            size="sm"
            className="ui-control-sm"
            variant="ghost"
            disabled={busy}
            onClick={() => run(current, 'clear')}
          >
            {m.library_progress_address_clear()}
          </Button>
          {targets && (!failure || failure === copy.unknown) && (
            <ContinuePlan
              key={JSON.stringify([viewer, page.id, page.revision, reading.revision, current, page.cursor, targets])}
              targets={targets}
              busy={busy}
              commit={(id) => run(current, 'done', id)}
            />
          )}
        </div>
      )}
      {failure && (
        <div ref={alert} tabIndex={-1} role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          {failure}
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => run()}>
            {m.library_collection_reload()}
          </Button>
        </div>
      )}
      {children}
    </Plan.Provider>
  );
}

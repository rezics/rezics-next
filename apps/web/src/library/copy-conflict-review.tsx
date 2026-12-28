import { ResourceIdentifier } from '../resource-identifier';
import { CopyPlatform } from './copy-platform';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { copyConditionDisplayText, copyConditionDraftOf } from './copy-condition';
import type { CopyDraft } from './copy-fields';
import type { CopyItem } from './copies-read';

const empty = (value: string | null | undefined) => value ?? '';

/** Keep local field edits and take newly read values only for fields the owner has not changed. */
export function adoptCopyConflictDraft(
  baseline: { draft: CopyDraft; kind: string },
  local: { draft: CopyDraft; kind: string },
  incoming: CopyItem,
): { copy: CopyItem; draft: CopyDraft; kind: string } {
  const incomingDraft: CopyDraft = {
    platformId: empty(incoming.platformId),
    externalItemId: empty(incoming.externalItemId),
    platformAccount: empty(incoming.platformAccount),
    status: incoming.status ?? '',
    location: empty(incoming.location),
    source: empty(incoming.source),
    acquiredOn: empty(incoming.acquiredOn),
    disposedOn: empty(incoming.disposedOn),
    note: empty(incoming.note),
    mediaCondition: copyConditionDraftOf(incoming.mediaCondition),
    packagingCondition: copyConditionDraftOf(incoming.packagingCondition),
  };
  const draft = { ...incomingDraft };
  for (const key of Object.keys(incomingDraft) as (keyof CopyDraft)[]) {
    if (local.draft[key] !== baseline.draft[key]) draft[key] = local.draft[key];
  }
  // Never attach local references to a concurrently selected platform, or the reverse.
  if (
    local.draft.platformId !== baseline.draft.platformId ||
    (incomingDraft.platformId !== baseline.draft.platformId &&
      (local.draft.externalItemId !== baseline.draft.externalItemId ||
        local.draft.platformAccount !== baseline.draft.platformAccount))
  ) {
    draft.platformId = local.draft.platformId;
    draft.externalItemId = local.draft.externalItemId;
    draft.platformAccount = local.draft.platformAccount;
  }
  const kind = local.kind !== baseline.kind ? local.kind : (incoming.kind ?? '');
  return { copy: incoming, draft, kind };
}

export type ConflictReview =
  | { state: 'idle' | 'loading' | 'unavailable' | 'forbidden' | 'closed' }
  | { state: 'ready'; copy: CopyItem };

export function CopyConflictReview({
  review,
  disabled,
  blockedGrades = false,
  onReview,
  onAccept,
}: {
  review: ConflictReview;
  disabled: boolean;
  blockedGrades?: boolean;
  onReview: () => void;
  onAccept: () => void;
}) {
  const copy = review.state === 'ready' ? review.copy : null;
  const showGrades =
    blockedGrades ||
    copy?.conditionEditing?.state === 'supported' ||
    (copy?.mediaCondition && copy.mediaCondition.state !== 'not_recorded') ||
    (copy?.packagingCondition && copy.packagingCondition.state !== 'not_recorded');
  return (
    <section
      aria-label={m.library_copy_conflict_review_title()}
      className="min-w-0 space-y-3 rounded-lg border border-border p-4"
    >
      <p>{m.library_copy_conflict_review_description()}</p>
      <Button
        type="button"
        variant="outline"
        className="ui-control"
        disabled={disabled || review.state === 'loading'}
        onClick={onReview}
      >
        {m.library_copy_conflict_review_open()}
      </Button>
      {review.state === 'loading' ? <p role="status">{m.library_copy_detail_loading()}</p> : null}
      {review.state === 'unavailable' ? <p role="status">{m.library_copy_detail_unavailable()}</p> : null}
      {review.state === 'forbidden' ? <p role="alert">{m.library_copy_detail_forbidden()}</p> : null}
      {review.state === 'closed' ? <p role="status">{m.platform_closed_message()}</p> : null}
      {copy ? (
        <>
          <h3 className="font-medium">{m.library_copy_conflict_review_title()}</h3>
          <dl className="space-y-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
            <div>
              <dt>{m.library_copy_kind()}</dt>
              <dd lang={copy.kindLabelLanguage}>{copy.kindLabel ?? copy.kind ?? m.library_other()}</dd>
            </div>
            <div>
              <dt>{m.library_copy_status()}</dt>
              <dd lang={copy.statusLabelLanguage}>{copy.statusLabel ?? copy.status}</dd>
            </div>
            <div>
              <dt>{m.library_copy_platform()}</dt>
              <dd>
                {copy.platformId ? (
                  <CopyPlatform platformId={copy.platformId} platformLabel={copy.platformLabel} />
                ) : (
                  '—'
                )}
              </dd>
            </div>
            <div>
              <dt>{m.library_copy_item_id()}</dt>
              <dd>
                {copy.externalItemId ? (
                  <ResourceIdentifier full label={m.library_copy_item_id()} value={copy.externalItemId} />
                ) : (
                  '—'
                )}
              </dd>
            </div>
            {[
              [m.library_copy_platform_account(), copy.platformAccount],
              [m.library_copy_location(), copy.location],
              [m.library_copy_source(), copy.source],
              [m.library_copy_acquired(), copy.acquiredOn],
              [m.library_copy_disposed(), copy.disposedOn],
              [m.library_copy_note(), copy.note],
              ...(showGrades
                ? [
                    [m.library_copy_condition_media(), copyConditionDisplayText(copy.mediaCondition)],
                    [m.library_copy_condition_packaging(), copyConditionDisplayText(copy.packagingCondition)],
                  ]
                : []),
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value || '—'}</dd>
              </div>
            ))}
          </dl>
          {copy.meaning !== 'known' ? (
            <p>{copy.meaning === 'unknown' ? m.library_copy_meaning_unknown() : m.library_history_unavailable()}</p>
          ) : null}
          {blockedGrades ? <p role="alert">{m.library_copy_condition_conflict()}</p> : null}
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={disabled || blockedGrades}
            onClick={onAccept}
          >
            {m.library_copy_conflict_review_accept()}
          </Button>
        </>
      ) : null}
    </section>
  );
}

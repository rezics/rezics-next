import type { ComponentProps } from 'react';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { m } from '../../paraglide/messages.js';
import { EvidenceDetails } from '../archive-progress-recovery/review';

import type { ReceivingCollectionReadback } from './readback';
import { RECEIVING_COLLECTION_PAGE } from './readback';
import type { ReceivingReadWindow } from './receiving-window';
import { Button } from '@rezics/ui/shadcn/button';

export type RecoveryPageAction = NonNullable<ComponentProps<typeof VisitedPageNavigation>['onSelect']>;
export type ReceivingCollectionActions = {
  onPage: RecoveryPageAction;
  onRetry: (trigger: HTMLButtonElement, keyboard: boolean) => void;
};

export function ArchiveReceivingCollection({
  page,
  window,
  busy,
  targets,
  onPage,
  onRetry,
}: ReceivingCollectionActions & {
  page: ReceivingCollectionReadback | null;
  window: ReceivingReadWindow;
  busy: boolean;
  targets?: ReadonlyMap<string, EntityPickerSubject>;
}) {
  const disabled = busy || window.loading;
  const visible = window.failure === 'denied' || window.failure === 'not-found' ? null : page;
  const titles = new Map([...(targets?.values() ?? [])].map((target) => [target.id, target.title]));
  return (
    <section
      className="grid min-w-0 gap-3"
      data-receiving-collection={visible?.id ?? ''}
      aria-labelledby="recovery-receiving-title"
      aria-busy={window.loading}
    >
      <h3
        id="recovery-receiving-title"
        tabIndex={-1}
        className="h-auto rounded-sm font-semibold [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {visible?.title ?? m.library_archive_recovery_receiving_title()}
      </h3>
      <p className="text-sm text-muted-foreground">
        {m.library_archive_recovery_receiving_scope({ limit: RECEIVING_COLLECTION_PAGE })}
      </p>
      {window.loading ? <p role="status">{m.library_archive_recovery_receiving_loading()}</p> : null}
      {window.failure ? (
        <div className="grid gap-2 rounded-md border p-3" role="status">
          <p>
            {window.failure === 'denied'
              ? m.library_archive_recovery_receiving_denied()
              : window.failure === 'not-found'
                ? m.library_archive_recovery_receiving_missing()
                : window.failure === 'invalid' || window.failure === 'conflict'
                  ? m.library_archive_recovery_receiving_stale()
                  : m.library_archive_recovery_receiving_unavailable()}
          </p>
          {visible ? <p>{m.library_archive_recovery_receiving_previous_displayed()}</p> : null}
        </div>
      ) : null}
      {visible ? (
        <>
          <p className="h-auto text-sm [overflow-wrap:anywhere]" data-receiving-presentation>
            <span className="font-medium">{m.library_archive_recovery_presentation_current()}: </span>
            {visible.presentationKindSource === 'owner' ? visible.presentationKind : m.library_collection_mixed_label()}
          </p>
          <p>
            {visible.visibility === 'private'
              ? m.library_visibility_private()
              : visible.visibility === 'public'
                ? m.library_visibility_public()
                : visible.visibility === 'unlisted'
                  ? m.library_visibility_unlisted()
                  : m.library_archive_present_unavailable()}
            {' · '}
            {m.library_archive_recovery_collection_members({ count: visible.memberCount })}
          </p>
          <p className="text-sm">{m.library_archive_recovery_receiving_shown({ count: visible.members.length })}</p>
          {visible.members.length ? (
            <ul
              role="list"
              className="divide-y divide-border"
              aria-label={m.library_archive_recovery_receiving_members()}
            >
              {visible.members.map((member) => (
                <li key={member.id} className="h-auto min-w-0 py-3 text-sm [overflow-wrap:anywhere]">
                  <p className="font-medium">
                    {member.resourceTitle ||
                      (member.subjectId ? titles.get(member.subjectId) : null) ||
                      m.library_archive_present_title_unavailable()}
                  </p>
                  {member.note !== null ? <p className="whitespace-pre-wrap">{member.note}</p> : null}
                </li>
              ))}
            </ul>
          ) : (
            <p role="status">
              {visible.next !== null ? m.public_read_sparse() : m.library_archive_recovery_receiving_empty()}
            </p>
          )}
          <EvidenceDetails value={visible} title={m.library_archive_entry_current()} />
        </>
      ) : null}
      <div className="flex w-fit min-w-0 max-w-full flex-wrap items-center gap-2">
        {visible ? (
          <VisitedPageNavigation
            allowEmptyCursor
            section={m.library_archive_recovery_receiving_navigation()}
            current={window.displayed?.cursor ?? undefined}
            trail={window.trail}
            offered={visible.next}
            busy={disabled}
            onSelect={onPage}
          />
        ) : null}
        {!visible || window.displayed?.cursor == null ? (
          <Button
            className="ui-control"
            variant="outline"
            type="button"
            disabled={disabled}
            onClick={(event) => onPage(undefined, 'first', event.currentTarget, !event.detail)}
          >
            {window.displayed || window.requested ? m.managed_refresh() : m.library_archive_recovery_read_collection()}
          </Button>
        ) : null}
        {window.failure ? (
          <Button
            className="ui-control"
            variant="outline"
            type="button"
            disabled={disabled}
            onClick={(event) => onRetry(event.currentTarget, !event.detail)}
          >
            {m.library_archive_recovery_receiving_retry()}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

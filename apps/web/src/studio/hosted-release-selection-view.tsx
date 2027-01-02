import { VersionPages } from './version-pages';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { type Ref, useRef } from 'react';
import { ResourceDetails } from '../resource-details';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { m } from '../paraglide/messages.js';
import { localizeHref, type Locale } from '../paraglide/runtime.js';
import { hostedTargetId, type HostedOutlineWindowPage } from './hosted-contract';
import { comparisonCopy } from './hosted-release-comparison-copy';
import { hostedOwnerBookHref } from './hosted-inventory';
import type { HostedReleasePreparationVisit, ReleaseState } from './hosted-release-preparation';
import { releaseSelectionCopy } from './hosted-release-selection-copy';

const control = 'ui-control text-start';

function firstDestinationIssue(items: HostedOutlineWindowPage['items']) {
  const seen = new Map<string, number>();
  for (const [index, item] of items.entries()) {
    const first = seen.get(item.occurrenceId);
    if (first !== undefined) return { kind: 'duplicate', index: first, occurrenceId: item.occurrenceId } as const;
    seen.set(item.occurrenceId, index);
    if (item.kind === 'chapter' && item.availability === 'unavailable')
      return { kind: 'unavailable', index, occurrenceId: item.occurrenceId } as const;
  }
  return null;
}

export function HostedReleaseSelectionView({
  visit,
  state,
  locale,
  heading,
  capture,
}: {
  heading: Ref<HTMLHeadingElement>;
  capture: (trigger: HTMLElement) => void;
  visit: HostedReleasePreparationVisit;
  state: Extract<ReleaseState, { kind: 'active' }>;
  locale: Locale;
}) {
  const copy = releaseSelectionCopy[locale];
  const { progress, selection, pending } = state;
  const issueRow = useRef<HTMLLIElement>(null);
  const required = selection?.required ?? [];
  const requiredPeers = identityPeers(
    required,
    (part) => part.occurrenceId,
    (part) => [part.title],
  );
  if (state.mode !== 'selection' || !progress || progress.stage.state !== 'collecting') return null;
  const editable = state.phase === 'selecting' && !state.busy && !state.running;
  const choices = selection?.occurrenceIds ?? [];
  const saved = selection?.saved ?? [];
  const outline = selection?.outline;
  const issue = outline?.kind === 'ready' ? firstDestinationIssue(outline.page.items) : null;
  const peers = identityPeers(
    outline?.kind === 'ready' ? outline.page.items : [],
    (item) => item.occurrenceId,
    (item) => [
      item.kind,
      item.availability === 'available' ? item.title : copy.unavailable,
      item.parentId ? (visit.parentTitle(item.parentId) ?? copy.part) : null,
      item.kind === 'chapter' && item.availability === 'available' ? item.selectedLanguage : null,
    ],
  );
  const format = (count: string | number) => new Intl.NumberFormat(locale).format(BigInt(count));
  return (
    <section className="min-w-0 space-y-4" aria-label={copy.heading} aria-busy={state.busy}>
      <h2 ref={heading} tabIndex={-1}>
        {copy.heading}
      </h2>
      <dl className="grid min-w-0 gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>{copy.inputCount}</dt>
        <dd className="break-all tabular-nums">{format(progress.stage.inputCount)}</dd>
      </dl>
      {state.changedSelection && outline?.kind === 'ready' ? <p role="alert">{copy.checkSelection}</p> : null}
      <p className="max-w-prose">{copy.languageScope}</p>
      {state.phase === 'unknown' && pending?.kind === 'append' ? (
        <div className="space-y-2 border-t border-border pt-4">
          <p>{copy.pending}</p>
          <dl>
            <dt>{copy.batch}</dt>
            <dd>
              <ResourceIdentifier label={copy.batch} value={pending.body.batchId} locale={locale} />
            </dd>
            <dt>{copy.unsent}</dt>
            <dd>{format(pending.body.occurrenceIds.length)}</dd>
          </dl>
        </div>
      ) : null}
      {outline ? (
        <section
          tabIndex={-1}
          className="min-w-0 space-y-3"
          aria-label={copy.page}
          aria-busy={outline.kind === 'loading'}
        >
          <h3>{copy.page}</h3>
          {outline.kind === 'loading' ? <p role="status">{copy.loading}</p> : null}
          {outline.kind === 'failed' ? (
            <div className="space-y-3">
              <p role="alert">{outline.error.kind === 'stale' ? copy.changed : copy.pageFailed}</p>
              <Button
                className={control}
                variant="outline"
                disabled={!editable}
                onClick={() => void visit.loadSelectionPage('retry')}
              >
                {outline.error.kind === 'stale' ? copy.heading : copy.retryPage}
              </Button>
            </div>
          ) : null}
          {outline.kind === 'ready' ? (
            <>
              {issue ? (
                <div className="space-y-2 rounded-lg border p-3">
                  <p role="status">
                    {issue.kind === 'duplicate' ? copy.duplicateOccurrence : copy.destinationUnavailable}{' '}
                    <ResourceIdentifier
                      label={m.studio_book_history_occurrence({}, { locale })}
                      value={issue.occurrenceId}
                      locale={locale}
                    />
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      className={control}
                      variant="outline"
                      type="button"
                      onClick={() => issueRow.current?.focus()}
                    >
                      {copy.showOutlineRow}
                    </Button>
                    <a
                      className="underline underline-offset-4"
                      href={localizeHref(`${hostedOwnerBookHref(state.owner.item, state.owner.viewer)}&points=1`, {
                        locale,
                      })}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {copy.openDraftOutline}
                    </a>
                  </div>
                </div>
              ) : null}
              <ul className="min-w-0 divide-y divide-border">
                {outline.page.items.map((item, index) => (
                  <li
                    key={`${item.occurrenceId}:${index}`}
                    ref={issue?.index === index ? issueRow : undefined}
                    tabIndex={issue?.index === index ? -1 : undefined}
                    className="min-w-0 py-2"
                  >
                    <label className="flex min-w-0 items-start gap-3">
                      <Checkbox
                        className="mt-0.5"
                        checked={choices.includes(item.occurrenceId) || saved.includes(item.occurrenceId)}
                        disabled={
                          !editable ||
                          item.availability !== 'available' ||
                          saved.includes(item.occurrenceId) ||
                          (issue?.kind === 'duplicate' && issue.occurrenceId === item.occurrenceId) ||
                          required.some((part) => part.occurrenceId === item.occurrenceId)
                        }
                        onCheckedChange={() => visit.choosePlacement(item.occurrenceId)}
                      />
                      <span className="min-w-0 space-y-1">
                        <span className="block break-words font-medium">
                          {item.availability === 'available' ? item.title : copy.unavailable}
                          {peers.has(item.occurrenceId) && (
                            <bdi className="ms-2 font-mono text-xs text-muted-foreground">
                              {shortenIdentifier(item.occurrenceId, peers.get(item.occurrenceId))}
                            </bdi>
                          )}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {item.kind === 'part' ? copy.part : copy.chapter}
                          {saved.includes(item.occurrenceId) ? <> · {copy.saved}</> : null}
                        </span>
                        {item.parentId && item.availability === 'available' ? (
                          <span className="block break-words text-sm text-muted-foreground">
                            {copy.parent} · <bdi>{visit.parentTitle(item.parentId) ?? copy.part}</bdi>
                          </span>
                        ) : null}
                        {item.kind === 'chapter' && item.availability === 'available' ? (
                          <span className="block text-sm text-muted-foreground">
                            {copy.defaultLanguage} · <bdi>{item.selectedLanguage ?? copy.unlabelledLanguage}</bdi>
                          </span>
                        ) : null}
                      </span>
                    </label>
                    <ResourceDetails
                      label={m.catalogue_technical_details({}, { locale })}
                      locale={locale}
                      className="studio-technical"
                    >
                      <dl>
                        <IdentifierDetail
                          label={m.studio_book_history_occurrence({}, { locale })}
                          value={item.occurrenceId}
                        />
                        {item.parentId ? (
                          <IdentifierDetail label={copy.parent} value={item.parentId} locale={locale} />
                        ) : (
                          <div>
                            <dt>{copy.parent}</dt>
                            <dd>{copy.root}</dd>
                          </div>
                        )}
                        {item.kind === 'chapter' && item.availability === 'available' ? (
                          <>
                            <IdentifierDetail
                              label={m.studio_book_history_pinned({}, { locale })}
                              value={item.target.revisionId}
                            />
                            <IdentifierDetail
                              label={
                                'documentId' in item.target
                                  ? comparisonCopy[locale].documentId
                                  : m.studio_revision_post({}, { locale })
                              }
                              value={hostedTargetId(item.target)}
                              locale={locale}
                            />
                          </>
                        ) : null}
                      </dl>
                    </ResourceDetails>
                  </li>
                ))}
              </ul>
              {required.length > 0 ? (
                <div role="status" aria-label={copy.required} className="space-y-1">
                  <p className="font-medium">{copy.required}</p>
                  <ul className="list-disc ps-6">
                    {required.map((part) => (
                      <li key={part.occurrenceId} className="wrap-anywhere">
                        <bdi>{part.title}</bdi>
                        {requiredPeers.has(part.occurrenceId) ? (
                          <bdi className="ms-2 font-mono text-xs">
                            {shortenIdentifier(part.occurrenceId, requiredPeers.get(part.occurrenceId))}
                          </bdi>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {selection?.missingParent ? <p role="status">{copy.missingParent}</p> : null}
              {choices.length > 0 && state.phase !== 'unknown' ? (
                <div className="space-y-3">
                  <p className="font-medium tabular-nums">
                    {copy.unsent} · {format(choices.length)}
                  </p>
                  <p className="max-w-prose">{copy.freezeHelp}</p>
                  <div className="flex flex-wrap gap-3">
                    {!selection?.missingParent ? (
                      <Button
                        className={control}
                        disabled={!editable}
                        onClick={(event) => {
                          capture(event.currentTarget);
                          void visit.appendSelection('prepare');
                        }}
                      >
                        {copy.finish}
                      </Button>
                    ) : null}
                    <Button
                      className={control}
                      variant="outline"
                      disabled={!editable}
                      onClick={(event) => {
                        capture(event.currentTarget);
                        void visit.appendSelection(
                          outline.page.nextCursor && !selection?.missingParent ? 'next' : null,
                        );
                      }}
                    >
                      {outline.page.nextCursor && !selection?.missingParent ? copy.next : copy.add}
                    </Button>
                  </div>
                </div>
              ) : null}
              <div className="flex flex-wrap items-start gap-3">
                {visit.selectionNavigation && (
                  <VersionPages
                    section={copy.page}
                    navigation={visit.selectionNavigation}
                    next={outline.page.nextCursor}
                    busy={!editable || choices.length > 0}
                    onMove={(movement, { trigger }) => {
                      trigger.closest('section')?.focus({ preventScroll: true });
                      void visit.loadSelectionPage(movement);
                    }}
                  />
                )}
              </div>
            </>
          ) : null}
        </section>
      ) : null}
      {progress.stage.inputCount !== '0' &&
      outline?.kind === 'ready' &&
      !choices.length &&
      state.phase === 'selecting' ? (
        <div className="space-y-3">
          <p className="max-w-prose">{copy.freezeHelp}</p>
          <Button
            className={control}
            disabled={!editable}
            onClick={(event) => {
              capture(event.currentTarget);
              void visit.freezeSelection();
            }}
          >
            {copy.freeze}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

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
  if (state.mode !== 'selection' || !progress) return null;
  const editable = state.phase === 'selecting' && !state.busy;
  const choices = selection?.occurrenceIds ?? [];
  const outline = selection?.outline;
  // Each page proves only the placements and pinned destinations disclosed in that page.
  const issue = outline?.kind === 'ready' ? firstDestinationIssue(outline.page.items) : null;
  const parts = new Map<string, string>();
  if (outline?.kind === 'ready' && issue?.kind !== 'duplicate') {
    for (const item of outline.page.items) {
      if (item.kind === 'part' && item.availability === 'available') parts.set(item.occurrenceId, item.title);
    }
  }
  const peers = identityPeers(
    outline?.kind === 'ready' ? outline.page.items : [],
    (item) => item.occurrenceId,
    (item) => [
      item.kind,
      item.availability === 'available' ? item.title : copy.unavailable,
      item.parentId ? (parts.get(item.parentId) ?? copy.part) : null,
      item.kind === 'chapter' && item.availability === 'available' ? item.selectedLanguage : null,
    ],
  );
  const format = (count: string | number) => new Intl.NumberFormat(locale).format(BigInt(count));
  const open = progress.stage.state === 'collecting';
  return (
    <section className="min-w-0 space-y-4" aria-label={copy.heading} aria-busy={state.busy}>
      <h2 ref={heading} tabIndex={-1}>
        {copy.heading}
      </h2>
      <dl className="grid min-w-0 gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>{copy.inputCount}</dt>
        <dd className="break-all tabular-nums">{format(progress.stage.inputCount)}</dd>
        <dt>{copy.inputState}</dt>
        <dd>{open ? copy.collecting : copy.frozen}</dd>
      </dl>
      <p className="max-w-prose">{copy.languageScope}</p>
      {pending?.kind === 'append' ? (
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
              <p role="alert">{copy.pageFailed}</p>
              <Button
                className={control}
                variant="outline"
                disabled={!editable}
                onClick={() => void visit.loadSelectionPage('retry')}
              >
                {copy.retryPage}
              </Button>
            </div>
          ) : null}
          {outline.kind === 'ready' ? (
            <>
              <p className="max-w-prose">{copy.help}</p>
              {progress.stage.inputCount !== '0' ? (
                <p className="studio-help max-w-prose">
                  {copy.choices} {copy.duplicates}
                </p>
              ) : null}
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
                        checked={choices.includes(item.occurrenceId)}
                        disabled={!editable || item.availability !== 'available'}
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
                        </span>
                        {item.parentId && item.availability === 'available' ? (
                          <span className="block break-words text-sm text-muted-foreground">
                            {copy.parent} · <bdi>{parts.get(item.parentId) ?? copy.part}</bdi>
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
              {choices.length && pending?.kind !== 'append' ? (
                <p className="tabular-nums">
                  {copy.unsent}: {format(choices.length)} · {copy.resolveChoices}
                </p>
              ) : null}
              <div className="flex flex-wrap items-start gap-3">
                <Button
                  className={control}
                  disabled={!editable || !choices.length}
                  onClick={(event) => {
                    capture(event.currentTarget);
                    void visit.appendSelection();
                  }}
                >
                  {copy.add}
                </Button>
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
      {open ? (
        <div className="space-y-3">
          <p className="max-w-prose">{progress.stage.inputCount === '0' ? copy.empty : copy.freezeHelp}</p>
          <Button
            className={control}
            disabled={!editable || progress.stage.inputCount === '0' || choices.length > 0}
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

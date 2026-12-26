import { useId } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Switch } from '@rezics/ui/shadcn/switch';
import type { Locale } from '../paraglide/runtime.js';
import { gamebookReleaseCopy } from './gamebook-release-copy';
import { GamebookReleaseField } from './gamebook-release-view';
import type { HostedReleasePreparationVisit, ReleaseState } from './hosted-release-preparation';
import { releaseSelectionCopy } from './hosted-release-selection-copy';

/** Fetch one exact page only after the author opts in. Keep the selected title across pages. */
export function PreparedGamebookField({
  state,
  visit,
  locale,
}: {
  state: Extract<ReleaseState, { kind: 'active' }>;
  visit: HostedReleasePreparationVisit;
  locale: Locale;
}) {
  const enable = useId();
  const copy = gamebookReleaseCopy[locale];
  const selectionCopy = releaseSelectionCopy[locale];
  const { gamebook, busy } = state;
  const outline = state.selection?.outline;
  const chapters = new Map<string, string>();
  if (outline?.kind === 'ready') {
    for (const item of outline.page.items) {
      if (item.kind !== 'chapter' || item.availability !== 'available') continue;
      chapters.set(item.occurrenceId, item.title);
    }
  }
  if (gamebook?.entryId && !chapters.has(gamebook.entryId))
    chapters.set(gamebook.entryId, gamebook.title ?? gamebook.entryId);
  // Two identical titles on this page, or one carried forward from a different
  // page, must still identify distinct placements even when their text is shared.
  const labels = new Map<string, string>();
  for (const [id, title] of chapters) {
    const repeated = Array.from(chapters).some(([other, label]) => other !== id && title === label);
    labels.set(id, repeated ? title + ' · ' + id : title);
  }
  return (
    <section className="grid min-w-0 gap-2">
      <Field orientation="horizontal">
        <FieldLabel className="min-h-10 w-fit" htmlFor={enable}>
          <Switch id={enable} disabled={busy} checked={!!gamebook} onCheckedChange={visit.enableGamebook} />
          {copy.enable}
        </FieldLabel>
      </Field>
      {gamebook ? (
        <>
          <GamebookReleaseField
            locale={locale}
            required
            disabled={busy || outline?.kind !== 'ready'}
            entryId={gamebook.entryId}
            chapters={labels}
            onChange={visit.chooseEntry}
          />
          {outline?.kind === 'loading' ? <p role="status">{selectionCopy.loading}</p> : null}
          {outline?.kind === 'failed' ? <p role="alert">{selectionCopy.pageFailed}</p> : null}
          <div className="flex flex-wrap gap-3">
            {outline?.kind === 'ready' && outline.page.nextCursor ? (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                disabled={busy}
                onClick={() => void visit.loadSelectionPage('next')}
              >
                {selectionCopy.next}
              </Button>
            ) : null}
            {outline?.kind === 'ready' && outline.cursor ? (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                disabled={busy}
                onClick={() => void visit.loadSelectionPage('first')}
              >
                {selectionCopy.first}
              </Button>
            ) : null}
            {outline?.kind === 'failed' ? (
              <Button
                type="button"
                className="ui-control"
                variant="outline"
                disabled={busy}
                onClick={() => void visit.loadSelectionPage('retry')}
              >
                {selectionCopy.retryPage}
              </Button>
            ) : null}
          </div>
        </>
      ) : state.owner.item.publicationId ? (
        <p className="studio-help">{copy.ordinary}</p>
      ) : null}
    </section>
  );
}

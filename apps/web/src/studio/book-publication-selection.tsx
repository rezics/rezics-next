import { type ReactNode, useId, useMemo } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { HostedOwnedBook } from './hosted-contract';
import { GamebookReleaseField, GamebookReleaseError } from './gamebook-release-view';
import { gamebookReleaseCopy } from './gamebook-release-copy';
import { bookReleaseCopy } from './book-release-copy';
import {
  ChapterActions,
  ChapterNotes,
  PublicationChapter,
  releaseChapters,
  publicationPeers,
  useChapterInspection,
  versionLabel,
} from './publication-chapter';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ExactVersionDetails } from './revisions';
import { bookChapterSelection, chapterNumbers, bookTocIndex, type BookChapterSelection } from './book-toc';
import type { StudioController, StudioState } from './controller';
import './book-publication-selection.css';

/** Publication inclusion stays separate from opening or organizing a draft. */
export function BookPublicationSelection({
  controller,
  state,
  owner,
  manuscriptHref,
}: {
  controller: StudioController;
  state: StudioState;
  owner: HostedOwnedBook | undefined;
  manuscriptHref: string | undefined;
}) {
  const structure = state.structure;
  const inspect = useChapterInspection(structure);
  const rowId = useId();
  const adapter = useMemo(() => {
    if (!structure) return { outline: null, error: false };
    try {
      const outline = bookTocIndex(structure);
      return { outline, error: false, peers: owner ? publicationPeers(outline.rows, true) : undefined };
    } catch {
      return { outline: null, error: true };
    }
  }, [structure, owner]);
  const locale = getLocale();
  const options = { locale };
  if (!structure) return null;
  if (adapter.error) return <p role="alert">{m.studio_book_outline_unavailable({}, options)}</p>;
  const outline = adapter.outline!;
  const positions = chapterNumbers(outline.rows);
  const release = state.currentBookPublication;
  const published = releaseChapters(release);
  const chapterTitle = (id: string) => {
    const row = outline.byId.get(id);
    if (!row) return published.get(id)?.title;
    const number = positions.get(id);
    return number === undefined ? row.placement.title : number.toLocaleString(locale) + '. ' + row.placement.title;
  };
  const chapters = new Map<string, string>();
  const entry = state.gamebookEntryId;
  if (owner) {
    for (const id of positions.keys())
      if (state.selectedOccurrences.has(id) || id === entry) chapters.set(id, chapterTitle(id)!);
    if (entry && !chapters.has(entry)) chapters.set(entry, chapterTitle(entry) ?? entry);
  }
  const excludedStart = !!entry && state.selectedOccurrences.size > 0 && !state.selectedOccurrences.has(entry);
  const problem = state.issue?.gamebook;
  const excluded = problem?.destinationId ?? (problem?.reason === 'missing_entry' ? problem.occurrenceId : undefined);
  const selections = bookChapterSelection(outline, state.selectedOccurrences);
  const disabled = Boolean(state.busy) || controller.hasUnresolvedCommand() || !controller.input.canPublish;
  return (
    <div
      className="studio-book-release-selection studio-stack"
      role="group"
      aria-label={m.studio_book_release_all({}, options)}
    >
      <div className="flex max-w-5xl flex-wrap items-center justify-between gap-x-3">
        <ReleaseChoice
          label={m.studio_book_release_all({}, options)}
          selection={selections.get(null)!}
          disabled={disabled}
          onChange={(checked) => controller.selectBookChapters(null, checked)}
        />
        <p className="studio-help">{m.studio_book_release_count(selections.get(null)!, options)}</p>
      </div>
      <ol className="studio-book-release-entries">
        {outline.rows.map(({ placement, depth }, index) => {
          const previous = published.get(placement.occurrenceId);
          const inspection = inspect(placement.occurrenceId);
          const namesake = adapter.peers?.get(placement.occurrenceId);
          const position = positions.get(placement.occurrenceId);
          const peer = namesake && position && namesake.position < position ? namesake : undefined;
          const target = placement.target;
          const selection = selections.get(placement.occurrenceId)!;
          return (
            <li
              ref={inspection.row}
              className="scroll-mt-20 min-w-0"
              key={placement.occurrenceId}
              style={{ marginInlineStart: `min(22%, ${Math.min(depth, 8) * 0.75}rem)` }}
            >
              <div id={rowId + index}>
                <ReleaseChoice
                  label={
                    target.kind === 'chapter' ? (
                      <>
                        <span className="sr-only">
                          {m.studio_book_release_chapter(
                            { title: namesake ? chapterTitle(placement.occurrenceId)! : placement.title },
                            options,
                          )}
                        </span>
                        <span className="font-semibold" aria-hidden="true">
                          {position?.toLocaleString(locale)}. {placement.title}
                        </span>
                      </>
                    ) : (
                      m.studio_book_release_part({ title: placement.title }, options)
                    )
                  }
                  description={target.kind === 'chapter' ? rowId + '-position-' + index : undefined}
                  selection={selection}
                  disabled={disabled}
                  onChange={(checked) =>
                    target.kind === 'chapter'
                      ? controller.toggleOccurrence(placement.occurrenceId, checked)
                      : controller.selectBookChapters(placement.occurrenceId, checked)
                  }
                />
                {target.kind === 'chapter' ? (
                  <div className="ps-7" id={rowId + '-position-' + index}>
                    <span className="sr-only">
                      {m.studio_book_outline_heading({}, options)} · {position?.toLocaleString(locale)}.{' '}
                    </span>
                    <ChapterNotes
                      document={target.document}
                      peer={peer}
                      start={
                        entry === placement.occurrenceId
                          ? excludedStart
                            ? gamebookReleaseCopy[locale].missing_entry
                            : bookReleaseCopy[locale].start
                          : undefined
                      }
                      version={release?.state === 'published' ? versionLabel(previous, target.document) : undefined}
                    />
                  </div>
                ) : null}
              </div>
              {target.kind === 'chapter' && owner ? (
                <>
                  <ChapterActions
                    document={target.document}
                    previous={previous}
                    peer={peer}
                    inspection={inspection}
                    disabled={disabled}
                    description={rowId + index}
                  />
                  {inspection.preview ? (
                    <div className="col-span-full">
                      <PublicationChapter
                        owner={owner}
                        controller={controller}
                        scope={structure}
                        previous={previous}
                        comparison={
                          inspection.preview === 'pair' && peer && position
                            ? { peer, position, title: placement.title }
                            : undefined
                        }
                        manuscriptHref={disabled ? undefined : manuscriptHref}
                        occurrenceId={placement.occurrenceId}
                        document={target.document}
                      />
                    </div>
                  ) : null}
                </>
              ) : target.kind === 'chapter' ? (
                <ExactVersionDetails exact={target.document} />
              ) : (
                <p className="studio-help">{m.studio_book_release_count(selection, options)}</p>
              )}
            </li>
          );
        })}
      </ol>
      {owner ? (
        <GamebookReleaseField
          locale={locale}
          disabled={disabled}
          entryId={entry}
          chapters={chapters}
          unavailable={excludedStart}
          onChange={controller.setGamebookEntry}
        />
      ) : null}
      {problem ? (
        <GamebookReleaseError
          locale={locale}
          title={chapterTitle}
          problem={problem}
          source={
            owner
              ? {
                  catalogueId: structure.catalogueId,
                  revision: structure.revision,
                  viewer: owner.viewer,
                  current: controller.current,
                  bookHref: manuscriptHref,
                }
              : undefined
          }
          action={
            excluded && positions.has(excluded) && !state.selectedOccurrences.has(excluded) ? (
              <Button
                type="button"
                disabled={disabled}
                variant="outline"
                className="ui-control mt-2 h-auto whitespace-normal text-foreground"
                onClick={() => controller.toggleOccurrence(excluded, true)}
              >
                {m.studio_book_release_chapter({ title: chapterTitle(excluded)! }, options)}
              </Button>
            ) : null
          }
        />
      ) : null}
    </div>
  );
}

function ReleaseChoice({
  description,
  label,
  selection,
  disabled,
  onChange,
}: {
  description?: string | undefined;
  label: ReactNode;
  selection: BookChapterSelection;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <Field orientation="horizontal" className="studio-book-release-choice">
      <FieldLabel htmlFor={id}>
        <Checkbox
          id={id}
          aria-describedby={description}
          checked={selection.total > 0 && selection.selected === selection.total}
          indeterminate={selection.selected > 0 && selection.selected < selection.total}
          disabled={disabled || selection.total === 0}
          onCheckedChange={onChange}
        />
        <span>{label}</span>
      </FieldLabel>
    </Field>
  );
}

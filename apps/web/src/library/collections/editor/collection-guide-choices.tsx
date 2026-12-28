import { ChapterDestination } from '../plan/destination';
import { planCopy } from '../plan/copy';
import { sameResource } from '@rezics/operations/resource';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState, type Ref } from 'react';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { CollectionNoteReader } from '../reader/collection-note-reader';
import type { memberLabel } from '../collection-resource';
import { COLLECTION_PRIVATE_COPY_LIMIT } from './collection-private-copy';
import { collectionPrivateCopyLabels } from './collection-private-copy-labels';
import { type CopyReading, type ReadingDraft } from './collection-copy-reading';
import type { GuideReading, GuideReview } from './collection-guide-review';
import { guideLabels } from './collection-guide-labels';

type Row = CopyReading & { title: NonNullable<ReturnType<typeof memberLabel>> };

export function GuideChoices({
  page,
  rows,
  drafts,
  missing,
  choices,
  change,
  preview,
  advance,
  restart,
  pending,
}: {
  page: GuideReview;
  rows: readonly Row[];
  drafts: ReadonlyMap<string, ReadingDraft>;
  missing: readonly ReadingDraft[];
  choices: Ref<HTMLFieldSetElement>;
  change: (id: string, draft?: ReadingDraft) => void;
  preview: (trigger: HTMLButtonElement) => void;
  advance: () => void;
  restart: (() => void) | undefined;
  pending: boolean;
}) {
  const words = guideLabels(getLocale());
  const labels = collectionPrivateCopyLabels(getLocale());
  const [removing, setRemoving] = useState<string>();
  const more = useRef<HTMLHeadingElement>(null);
  const advancing = useRef(false);
  useLayoutEffect(() => {
    if (!advancing.current) return;
    advancing.current = false;
    more.current?.focus();
  }, [page]);
  const kept = page.readings.filter((item) => item.current);
  const moved = kept.some((item, i) => i > 0 && item.position < kept[i - 1]!.position);
  function choice(row: Row, item?: GuideReading) {
    const draft = drafts.get(row.id);
    const mismatch = draft && !sameResource(draft.target, row.target);
    const saved = item?.personalNote ?? '';
    const edited = draft && !mismatch && draft.note !== saved;
    const title = row.title.text || m.subject_value_unlabelled();
    const occurrence = item
      ? words.original + ' ' + item.position
      : m.library_member_occurrence({ title, position: row.position });
    return (
      <li key={row.id} className="min-w-0 py-2">
        <label className="ui-touch-target flex min-w-0 items-center gap-3 font-semibold">
          <input
            type="checkbox"
            aria-label={item ? title + ' · ' + occurrence : occurrence}
            className="size-4 shrink-0 accent-primary"
            checked={!!draft && !mismatch}
            disabled={mismatch || (!draft && drafts.size >= COLLECTION_PRIVATE_COPY_LIMIT)}
            onChange={(event) => {
              if (edited && !event.currentTarget.checked) {
                setRemoving(row.id);
                return;
              }
              setRemoving(undefined);
              change(
                row.id,
                event.currentTarget.checked
                  ? {
                      id: row.id,
                      target: row.target,
                      position: row.position,
                      sourceNote: row.sourceNote,
                      note: saved,
                    }
                  : undefined,
              );
            }}
          />
          <span lang={row.title.lang ?? undefined} className="wrap-anywhere">
            {item ? title : occurrence}
          </span>
        </label>
        <div className="ms-7 grid min-w-0 gap-2 md:grid-cols-2 md:gap-6">
          <div className="min-w-0 space-y-1">
            {item && (
              <p className="font-medium">
                {words.original} {item.position}
                {item.noteChanged || (draft && draft.sourceNote !== row.sourceNote) ? ' · ' + labels.updated : ''}
              </p>
            )}
            {item?.destinationChanged && <p>{planCopy[getLocale()].change}</p>}
            <ChapterDestination subjectId={row.target.id} destination={row.destination} />
            <CollectionNoteReader note={row.sourceNote} occurrence={occurrence} className="border-s-2 ps-3" />
          </div>
          <div className="min-w-0 space-y-1">
            {item && !item.inPlan && <p>{words.dropped}</p>}
            {saved && (
              <>
                <p className="font-medium">{words.saved}</p>
                <CollectionNoteReader note={saved} occurrence={words.saved + ' ' + occurrence} />
              </>
            )}
            {edited && (
              <>
                <p className="font-medium">{words.draft}</p>
                <p className="whitespace-pre-wrap wrap-anywhere">{draft.note || '—'}</p>
                {removing === row.id && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      onClick={() => setRemoving(undefined)}
                    >
                      {m.editor_cancel()}
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      className="ui-control"
                      onClick={() => {
                        setRemoving(undefined);
                        change(row.id);
                      }}
                    >
                      {labels.remove}
                    </Button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </li>
    );
  }
  const others = rows.filter((row) => page.others.some((member) => member.id === row.id));
  return (
    <>
      <fieldset disabled={pending} ref={choices} tabIndex={-1} className="min-w-0 space-y-2">
        <legend>{words.help}</legend>
        <p className="mt-3 text-muted-foreground">
          {words.revision} {page.copiedRevision}
          {page.currentRevision !== page.copiedRevision && <> → {page.currentRevision}</>}
          {moved && <span className="font-medium text-foreground"> · {words.moved}</span>}
        </p>
        <h4 className="font-semibold">{words.order}</h4>
        <ol className="divide-y">
          {page.readings.map((item) => {
            const row = rows.find((current) => current.id === item.current?.id);
            return row ? (
              choice(row, item)
            ) : (
              <li className="space-y-1 py-3" key={item.position}>
                <p>
                  {words.original} {item.position} · {words.missing}
                </p>
                {item.personalNote && (
                  <CollectionNoteReader note={item.personalNote} occurrence={words.saved + ' ' + item.position} />
                )}
              </li>
            );
          })}
        </ol>
        {(others.length > 0 || page.next || restart) && (
          <>
            <h4 className="scroll-mt-32 pt-2 font-semibold" ref={more} tabIndex={-1}>
              {words.other}
            </h4>
            <ol className="divide-y">{others.map((row) => choice(row))}</ol>
            <div className="flex flex-wrap gap-2">
              {restart && (
                <Button
                  type="button"
                  className="ui-control"
                  variant="outline"
                  disabled={!!removing}
                  onClick={() => {
                    advancing.current = true;
                    restart();
                  }}
                >
                  {m.library_dynamic_page_reader_first_page()}
                </Button>
              )}
              {page.next && (
                <Button
                  variant="outline"
                  type="button"
                  className="ui-control"
                  disabled={!!removing}
                  onClick={() => {
                    advancing.current = true;
                    advance();
                  }}
                >
                  {words.more}
                </Button>
              )}
            </div>
          </>
        )}
        {missing.map((draft) => (
          <div key={draft.id} className="space-y-2 py-2">
            <p role="alert">
              {words.draft} {draft.position} · {labels.missing}
            </p>
            <p className="whitespace-pre-wrap wrap-anywhere">{draft.note}</p>
            <Button type="button" variant="outline" className="ui-control" onClick={() => change(draft.id)}>
              {labels.remove}
            </Button>
          </div>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          className="ui-control"
          disabled={pending || !drafts.size || !!missing.length || !!removing}
          onClick={(event) => preview(event.currentTarget)}
        >
          {labels.preview}
        </Button>
        <span role="status">
          {pending ? m.library_filtered_add_working() : m.library_collection_selection_count({ count: drafts.size })}
        </span>
      </div>
    </>
  );
}

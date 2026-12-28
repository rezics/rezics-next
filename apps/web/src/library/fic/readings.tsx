import { FIC_READING_LIMIT, isFicReading, type FicItem, type FicReading } from '@rezics/operations/fic';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ficCopy } from './copy';
import { editCopy } from './edit-copy';
import { activeReading, ficDraft, readingStatuses, todayLocal, withReading } from './model';
import { FicChoice, formatChapter } from './point';
import { readCopy } from './read-copy';
import { control, useFic, useFicEdit } from './visit';

function EditReading({ item, index, close }: { item: FicItem; index: number; close: () => void }) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const edit = editCopy[locale];
  const { shelf, refresh } = useFic();
  const { busy, issue, failure, save } = useFicEdit();
  const before = item.readings?.[index];
  const [status, select] = useState<FicReading['status']>(before?.status ?? 'reading');
  const [startedAt, start] = useState(before?.startedAt ?? todayLocal());
  const [finishedAt, end] = useState(before?.finishedAt ?? (before?.status === 'finished' ? '' : todayLocal()));
  const [chapter, setChapter] = useState(before?.chapter === undefined ? '' : String(before.chapter));
  const [note, noteDown] = useState(before?.note ?? '');
  const [removing, remove] = useState(false);
  const [invalid, warn] = useState(false);
  const locked = busy || failure === 'unknown';
  const title = before ? edit.correct : index === 0 ? copy.startReading : copy.reread;
  function apply() {
    const reading: FicReading = {
      status,
      startedAt,
      ...(chapter ? { chapter: Number(chapter) } : {}),
      ...(status === 'finished' && finishedAt ? { finishedAt } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    if (!isFicReading(reading)) return warn(true);
    warn(false);
    void save({ item, draft: withReading(ficDraft(item), reading, index) }, close);
  }
  function erase() {
    const { readings, ...draft } = ficDraft(item);
    const next = readings?.filter((_, i) => i !== index);
    void save({ item, draft: next?.length ? { ...draft, readings: next } : draft }, close);
  }
  return (
    <form
      autoComplete="off"
      className="min-w-0 space-y-3 py-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!removing) apply();
      }}
    >
      <h3 className="font-semibold">
        {title} · {index + 1}
      </h3>
      <fieldset disabled={locked || removing} className="min-w-0 space-y-3">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <FicChoice
            label={edit.status}
            disabled={locked || removing}
            value={status}
            onChange={select}
            options={readingStatuses.map((value) => ({ value, label: text[value] }))}
          />
          <label className="grid min-w-0 gap-1 font-medium">
            {copy.position}
            <Input
              type="number"
              min={0}
              max={1000000}
              inputMode="numeric"
              value={chapter}
              onChange={(event) => setChapter(event.target.value)}
            />
          </label>
          <label className="grid min-w-0 gap-1 font-medium">
            {edit.started}
            <Input
              type="date"
              required
              value={startedAt}
              max="9999-12-31"
              onChange={(event) => start(event.target.value)}
            />
          </label>
          {status === 'finished' && (
            <label className="grid min-w-0 gap-1 font-medium">
              {edit.ended} · {edit.optional}
              <Input
                type="date"
                value={finishedAt}
                min={startedAt}
                max="9999-12-31"
                onChange={(event) => end(event.target.value)}
              />
            </label>
          )}
        </div>
        <label className="grid gap-1 font-medium">
          {text.note}
          <Textarea rows={2} maxLength={256} value={note} onChange={(event) => noteDown(event.target.value)} />
        </label>
      </fieldset>
      {invalid && (
        <p role="alert" className="text-destructive">
          {edit.dates}
        </p>
      )}
      {issue && (
        <p role="alert" className="text-destructive">
          {issue}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {failure === 'changed' ? (
          <Button
            className={control}
            type="button"
            onClick={() => {
              close();
              refresh();
            }}
          >
            {copy.reload}
          </Button>
        ) : removing ? (
          <Button type="button" variant="destructive" className={control} disabled={busy} onClick={erase}>
            {failure === 'unknown' ? text.retry : edit.confirm}
          </Button>
        ) : (
          <Button type="submit" className={control} disabled={busy}>
            {failure === 'unknown' ? text.retry : shelf.kind === 'device' ? copy.saveHere : text.save}
          </Button>
        )}
        <Button
          type="button"
          className={control}
          variant="outline"
          disabled={busy}
          onClick={removing && !locked ? () => remove(false) : close}
        >
          {text.cancel}
        </Button>
        {before && !removing && (
          <Button type="button" variant="ghost" disabled={locked} className={control} onClick={() => remove(true)}>
            {edit.deleteReading}
          </Button>
        )}
      </div>
    </form>
  );
}

export function ReadingHistory({
  item,
  jumpToNotes,
  matches,
  progressOpen,
}: {
  item: FicItem;
  jumpToNotes: Ref<() => void>;
  matches: number[] | undefined;
  progressOpen: boolean;
}) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const edit = editCopy[locale];
  const [editing, choose] = useState<number>();
  const [all, showAll] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useImperativeHandle(jumpToNotes, () => () => {
    // Switching the filter mid-correction could unmount the reader's draft.
    if (editing === undefined) showAll(false);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  });
  const records = item.readings ?? [];
  const size = records.length;
  const selected = !all && matches ? new Set(matches) : undefined;
  const completeHistory = !selected || selected.size === size;
  const close = () => choose(undefined);
  return (
    <section className="min-w-0 space-y-2 border-t pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-20 text-base font-semibold">
          {selected && (
            <span className="block">
              {text.readingNotes} · {selected.size}
            </span>
          )}
          {completeHistory && (
            <span className={selected ? 'block text-sm font-normal text-muted-foreground' : undefined}>
              {edit.history}{' '}
              <span className="whitespace-nowrap text-muted-foreground tabular-nums">
                · {size} / {FIC_READING_LIMIT}
              </span>
            </span>
          )}
        </h2>
        {matches && matches.length < size && (
          <Button
            className={control}
            type="button"
            variant="outline"
            disabled={editing !== undefined}
            onClick={() => showAll(!all)}
          >
            {all ? text.readingNotes + ' · ' + matches.length : text.allReadings + ' · ' + size}
          </Button>
        )}
        {editing === undefined && size < FIC_READING_LIMIT && completeHistory && (
          <Button className={control} type="button" variant="outline" onClick={() => choose(size)}>
            {size ? copy.reread : copy.startReading}
          </Button>
        )}
      </div>
      {size >= FIC_READING_LIMIT && (!progressOpen || activeReading(item)) && <p>{edit.limit}</p>}
      {editing === size && <EditReading key={size} index={size} item={item} close={close} />}
      {size > 0 && (
        <ol className="divide-y" reversed>
          {records
            .map((reading, index) => {
              if (selected && !selected.has(index)) return null;
              const until = reading.status === 'finished' ? (reading.finishedAt ?? edit.undated) : undefined;
              return (
                <li key={index} className="min-w-0 py-2">
                  {editing === index ? (
                    <EditReading item={item} index={index} close={close} />
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-x-3">
                        <div className="space-y-1">
                          <p className="font-medium">
                            {size > 1 && <>#{index + 1} · </>}
                            {text[reading.status]}
                            {reading.chapter !== undefined && ' · ' + formatChapter(reading.chapter, locale)}
                          </p>
                          <p className="text-sm text-muted-foreground tabular-nums">
                            {reading.startedAt}
                            {until && ' – ' + until}
                          </p>
                        </div>
                        <Button
                          type="button"
                          className={control}
                          variant="ghost"
                          aria-label={size > 1 ? edit.correct + ' · #' + (index + 1) : undefined}
                          disabled={editing !== undefined}
                          onClick={() => choose(index)}
                        >
                          {edit.correct}
                        </Button>
                      </div>
                      {reading.note && (
                        <p dir="auto" className="mt-1 whitespace-pre-wrap">
                          {reading.note}
                        </p>
                      )}
                    </>
                  )}
                </li>
              );
            })
            .reverse()}
        </ol>
      )}
    </section>
  );
}

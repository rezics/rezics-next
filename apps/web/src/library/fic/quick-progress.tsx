import { FIC_READING_LIMIT, type FicItem, type FicPoint, type FicReading } from '@rezics/operations/fic';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useLayoutEffect, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ficCopy } from './copy';
import { editCopy } from './edit-copy';
import {
  activeReading,
  currentFicReading,
  ficDraft,
  needsNewReveal,
  pointReadiness,
  readingStatuses,
  todayLocal,
  withProgress,
} from './model';
import { FicChoice, FicPointFields, formatChapter, formatFicPoint } from './point';
import { readCopy } from './read-copy';
import { covered } from './today';
import { control, useFic, useFicEdit } from './visit';

export function Position({ item }: { item: FicItem }) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const last = currentFicReading(item);
  return (
    <div className="space-y-1 text-sm text-muted-foreground">
      {item.canon && (
        <p>
          {text.canon} · <bdi>{formatFicPoint(item.canon, locale)}</bdi>
        </p>
      )}
      {last && (
        <p>
          {text[last.status]}
          {last.chapter !== undefined && ' · ' + formatChapter(last.chapter, locale)}
        </p>
      )}
    </div>
  );
}

export function QuickProgress({
  item,
  close,
  waiting = item.waiting,
  cover,
}: {
  item: FicItem;
  close: () => void;
  waiting?: FicPoint | undefined;
  cover?: () => void;
}) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const edit = editCopy[locale];
  const { shelf, refresh } = useFic();
  const form = useRef<HTMLFormElement>(null);
  const original = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    form.current?.focus({ preventScroll: true });
    form.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const [day] = useState(() => todayLocal());
  const current = activeReading(item);
  const [status, select] = useState<FicReading['status']>(current?.status ?? 'reading');
  const [finishedAt, end] = useState(day);
  const [canon, setCanon] = useState<FicPoint | undefined>(item.canon);
  const [chapter, setChapter] = useState('');
  const { save, busy, issue, failure } = useFicEdit();
  const size = item.readings?.length ?? 0;
  const full = !current && size >= FIC_READING_LIMIT;
  const locked = busy || failure === 'unknown';
  const readingChanged = !!chapter || (!!current && current.status !== status);
  const hasChange = readingChanged || JSON.stringify(canon) !== JSON.stringify(item.canon);
  return (
    <form
      ref={form}
      aria-label={copy.progress}
      tabIndex={-1}
      className="min-w-0 scroll-mt-20 space-y-2 border-s-2 ps-3 text-sm focus:outline-none"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        if (!hasChange) return;
        const { canon: _old, ...draft } = ficDraft(item);
        const changed = readingChanged
          ? withProgress(
              draft,
              {
                status,
                ...(chapter ? { chapter: Number(chapter) } : {}),
                ...(status === 'finished' && finishedAt ? { finishedAt } : {}),
              },
              day,
            )
          : draft;
        const next = canon ? { ...changed, canon: { ...canon, version: canon.version.trim() } } : changed;
        void save({ item, draft: next }, () => {
          if (needsNewReveal(item, next)) cover?.();
          close();
        });
      }}
    >
      <fieldset className="min-w-0 space-y-2" disabled={locked}>
        {full ? (
          <p>{edit.limit}</p>
        ) : (
          <>
            {!current && size > 0 && (
              <p className="font-medium">
                {copy.reread}
                {!covered(item) && (
                  <span className="whitespace-nowrap text-muted-foreground tabular-nums">
                    {' '}
                    · #{size + 1} / {FIC_READING_LIMIT}
                  </span>
                )}
              </p>
            )}
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <label className="grid min-w-0 gap-1 font-medium">
                {copy.position}
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={1000000}
                  value={chapter}
                  placeholder={current?.chapter !== undefined ? String(current.chapter) : ''}
                  onChange={(event) => setChapter(event.target.value)}
                />
              </label>
              {(current || chapter) && (
                <FicChoice
                  label={edit.status}
                  disabled={locked}
                  value={status}
                  onChange={select}
                  options={readingStatuses.map((value) => ({ value, label: text[value] }))}
                />
              )}
              {(current || chapter) && status === 'finished' && (
                <label className="grid min-w-0 gap-1 font-medium">
                  {edit.ended} · {edit.optional}
                  <Input
                    type="date"
                    min={current?.startedAt ?? day}
                    max="9999-12-31"
                    value={finishedAt}
                    onChange={(event) => end(event.target.value)}
                  />
                </label>
              )}
            </div>
          </>
        )}
        {waiting && pointReadiness(waiting, canon) !== 'ready' && (
          <Button
            type="button"
            className={control + ' flex-col items-start rounded-xl text-start'}
            variant="outline"
            onClick={() => {
              setCanon({ ...waiting });
              original.current?.focus({ preventScroll: true });
              original.current?.scrollIntoView({ block: 'start' });
            }}
          >
            <span>{copy.usePoint}</span>
            <bdi className="font-normal">{formatFicPoint(waiting, locale)}</bdi>
          </Button>
        )}
        <div className="min-w-0 scroll-mt-20 space-y-2 focus:outline-none" ref={original} tabIndex={-1}>
          <FicPointFields
            label={text.canon}
            value={canon}
            onChange={setCanon}
            disabled={locked}
            initial={item.waiting}
          />
          {canon && <p className="max-w-prose text-muted-foreground">{copy.progressHelp}</p>}
        </div>
      </fieldset>
      {issue && (
        <p role="alert" className="text-destructive">
          {issue}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {failure === 'changed' ? (
          <Button
            type="button"
            className={control}
            onClick={() => {
              close();
              refresh();
            }}
          >
            {copy.reload}
          </Button>
        ) : (
          <Button className={control} type="submit" disabled={busy || !hasChange}>
            {failure === 'unknown' ? text.retry : shelf.kind === 'device' ? copy.saveHere : text.save}
          </Button>
        )}
        <Button className={control} type="button" variant="ghost" disabled={busy} onClick={close}>
          {text.cancel}
        </Button>
      </div>
    </form>
  );
}

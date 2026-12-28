import type { FicItem, FicPoint } from '@rezics/operations/fic';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { ficCopy } from './copy';
import { currentFicReading, ficDraft, todayLocal, withChapter } from './model';
import { FicPointFields, formatFicPoint } from './point';
import { readCopy } from './read-copy';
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
          {last.chapter !== undefined && (
            <>
              {' '}
              · {text.chapter} {last.chapter.toLocaleString(locale)}
            </>
          )}
        </p>
      )}
    </div>
  );
}

export function QuickProgress({ item, close, updated }: { item: FicItem; close: () => void; updated: () => void }) {
  const locale = getLocale();
  const text = ficCopy[locale];
  const copy = readCopy[locale];
  const { shelf } = useFic();
  const [day] = useState(() => todayLocal());
  const last = currentFicReading(item);
  const [canon, setCanon] = useState<FicPoint | undefined>(item.canon);
  const [chapter, setChapter] = useState('');
  const { save, busy, issue, failure } = useFicEdit();
  const newReading = last?.status === 'finished' || last?.status === 'dropped';
  return (
    <form
      className="min-w-0 space-y-2 border-s-2 ps-3 text-sm"
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        const { canon: _old, ...draft } = ficDraft(item);
        const changed = chapter ? withChapter(draft, Number(chapter), day) : draft;
        void save(
          { item, draft: canon ? { ...changed, canon: { ...canon, version: canon.version.trim() } } : changed },
          updated,
        );
      }}
    >
      <fieldset className="min-w-0 space-y-2" disabled={busy || failure === 'unknown'}>
        <label className="grid max-w-xs gap-1 font-medium">
          {newReading && <span>{copy.reread}</span>}
          {copy.position}
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={1000000}
            value={chapter}
            placeholder={!newReading && last?.chapter !== undefined ? String(last.chapter) : ''}
            onChange={(event) => setChapter(event.target.value)}
          />
        </label>
        <FicPointFields
          label={text.canon}
          value={canon}
          onChange={setCanon}
          disabled={busy || failure === 'unknown'}
          initial={item.waiting}
        />
        {canon && <p className="max-w-prose text-muted-foreground">{copy.progressHelp}</p>}
      </fieldset>
      {issue && (
        <p role="alert" className="text-destructive">
          {issue}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {failure === 'changed' ? (
          <Button type="button" className={control} onClick={updated}>
            {copy.reload}
          </Button>
        ) : (
          <Button
            className={control}
            type="submit"
            disabled={busy || (!chapter && JSON.stringify(canon) === JSON.stringify(item.canon))}
          >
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

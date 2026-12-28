import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { getLocale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { knowledgeControl } from '../workspace';
import { csvCopy } from './csv-copy';
import { memoSheetCopy } from './memo-sheet-copy';
import type { MemoFile, Survey } from './memo-sheet';
import { totalsCopy } from './totals-copy';

function same(left: string[], right: string[]) {
  return left.length === right.length && left.every((s, i) => s === right[i]);
}

export function MemoSheetPicker({
  file,
  choose,
  cancel,
}: {
  file: MemoFile;
  choose: (rows: Survey[]) => void;
  cancel: () => void;
}) {
  const locale = getLocale();
  const words = memoSheetCopy[locale];
  const [selection, setSelection] = useState<number[]>([]);
  const valid = file.candidates.filter((row): row is Survey => 'values' in row);
  const selected = valid.filter((row) => selection.includes(row.number));
  const first = selected[0];
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section className="space-y-3 border-t border-border pt-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold">
          {m.notes_transfer_choose()}
        </h2>
        <bdi>{file.name}</bdi>
      </div>
      <p>{words.guide}</p>
      <div className="divide-y divide-border border-y border-border">
        {file.candidates.map((row) => {
          const n = row.number;
          const name = `${words.memo} ${n}`;
          if ('issue' in row)
            return (
              <p key={n} className="py-3 text-muted-foreground">
                {name} · {words[row.issue]}
              </p>
            );
          const checked = selection.includes(n);
          const other = first && !same(first.labels, row.labels);
          const repeat = valid.find(
            (item) => item.number < n && same(item.labels, row.labels) && same(item.values, row.values),
          );
          const date = valid.find((item) => item.number < n && item.heading === row.heading);
          return (
            <article key={n} className="grid gap-2 py-3 @2xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] @2xl:gap-6">
              <div>
                <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
                  <Checkbox
                    disabled={!!other}
                    checked={checked}
                    onCheckedChange={(on) => setSelection(on ? [...selection, n] : selection.filter((i) => i !== n))}
                  />
                  {name} · <bdi dir="ltr">{row.heading}</bdi>
                </label>
                <p className="text-muted-foreground">
                  {words.captured} · <bdi>{row.captured}</bdi>
                </p>
                <p className="text-muted-foreground">{m.notes_export_saved({ date: row.saved })}</p>
                {date && (
                  <p>
                    {words.heading} #{date.number}
                  </p>
                )}
                {repeat && (
                  <p>
                    {words.repeat} #{repeat.number}
                  </p>
                )}
                {other && <p>{words.other}</p>}
              </div>
              <dl className="grid content-start gap-2 @md:grid-cols-2 @4xl:grid-cols-3">
                {row.labels.map((label, index) => (
                  <div key={label}>
                    <dt className="text-muted-foreground" dir="auto">
                      {label}
                    </dt>
                    <dd className="whitespace-pre-wrap" dir="auto">
                      {row.values[index] || <i>{totalsCopy[locale].missing}</i>}
                    </dd>
                  </div>
                ))}
              </dl>
            </article>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button className={knowledgeControl} disabled={!first} onClick={() => choose(selected)}>
          {csvCopy[locale].map} · {selected.length}
        </Button>
        <Button variant="ghost" className={knowledgeControl} onClick={cancel}>
          {m.editor_cancel()}
        </Button>
      </div>
    </section>
  );
}

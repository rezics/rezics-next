import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { Square } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../paraglide/messages.js';
import { weekPlanCopy } from './memo-week-plan-copy';
import { composePlan, planEntries, type WeekPlanInput } from './memo-week-plan';
import { weekToolbar } from './memo-week-passages';
import type { WeekSource } from './memo-week';
import { knowledgeControl } from './workspace';

const pageSize = 12;

export function WeekPlanner({
  preview,
  show,
  sources,
  title,
  input,
  change,
  back,
  insert,
  reading,
  busy,
  updated,
}: {
  preview: DocumentSnapshot | undefined;
  show: (body: DocumentSnapshot | undefined) => void;
  sources: WeekSource[];
  title: string;
  input: WeekPlanInput;
  change: (input: WeekPlanInput) => void;
  back: () => void;
  insert: (body: DocumentSnapshot) => void;
  reading: number | undefined;
  busy: boolean;
  updated: string | undefined;
}) {
  const copy = weekPlanCopy();
  const entries = useMemo(() => planEntries(sources, (date) => m.notes_original_date({ date })), [sources]);
  const [start, page] = useState(0);
  const changed = sources.find((source) => source.id === updated);
  const [tooLong, limit] = useState(false);
  const first = useRef<HTMLButtonElement>(null);
  const checking = reading !== undefined;
  const selected = useMemo(() => entries.filter((item) => input.chosen.has(item.key)), [entries, input.chosen]);
  const end = Math.min(start + pageSize, entries.length);
  useLayoutEffect(() => {
    first.current?.focus({ preventScroll: true });
    first.current?.scrollIntoView({ block: 'start' });
  }, [start, preview]);
  function update(next: WeekPlanInput) {
    limit(false);
    change(next);
  }
  function proceed() {
    if (checking || !selected.length) return;
    if (preview) return insert(preview);
    const body = composePlan(title, input.note, selected);
    if (body) show(body);
    else limit(true);
  }
  return (
    <>
      <div className={weekToolbar}>
        <div className="flex flex-wrap items-center justify-between gap-1">
          <Button
            type="button"
            className={knowledgeControl + ' scroll-mt-36'}
            disabled={checking}
            ref={first}
            variant="ghost"
            onClick={() => (preview ? show(undefined) : back())}
          >
            {preview ? m.notes_week_edit() : m.knowledge_memo_insert_back()}
          </Button>
          <Button
            type="button"
            className={knowledgeControl}
            disabled={!selected.length || checking || (!!preview && busy)}
            onClick={proceed}
          >
            {preview ? m.notes_week_start() : m.notes_week_preview()}
          </Button>
        </div>
        <p role="status" className="mt-1 text-muted-foreground">
          {reading !== undefined
            ? m.notes_export_checking({ n: reading + 1, count: sources.length })
            : entries.length
              ? m.notes_export_count({ count: selected.length, limit: entries.length })
              : m.notes_tasks_empty()}
        </p>
        {busy && <p role="status">{m.notes_week_busy()}</p>}
        {tooLong && <p role="alert">{copy.limit}</p>}
      </div>
      {preview ? (
        <div className="space-y-3 py-2 text-base whitespace-pre-wrap">
          <h3 className="font-semibold">{title}</h3>
          {input.note && <p dir="auto">{input.note}</p>}
          {selected.map(({ source, key, text, origin }, i) => (
            <div key={key}>
              {selected[i - 1]?.source !== source && <p className="mb-1 text-sm text-muted-foreground">{origin}</p>}
              <p className="flex gap-2">
                <Square aria-hidden className="mt-1 size-4 shrink-0" />
                <bdi>{text}</bdi>
              </p>
            </div>
          ))}
        </div>
      ) : (
        <>
          {changed && (
            <p role="status" className="py-1">
              {changed.date} · {changed.open.length ? copy.changed : m.notes_tasks_empty()}
            </p>
          )}
          {(entries.length > 0 || input.note) && (
            <label className="block font-medium">
              {copy.note}
              <Textarea
                className="mt-1 min-h-16 text-base font-normal"
                rows={2}
                value={input.note}
                onChange={(event) => update({ ...input, note: event.currentTarget.value })}
              />
            </label>
          )}
          {entries.length > pageSize && (
            <div className="flex flex-wrap items-center justify-between gap-1">
              <Button
                variant="outline"
                className={knowledgeControl}
                disabled={!start}
                onClick={() => page(start - pageSize)}
              >
                {m.notes_unchecked_previous()}
              </Button>
              <span>
                {start + 1}–{end}
              </span>
              <Button
                variant="outline"
                className={knowledgeControl}
                disabled={end === entries.length}
                onClick={() => page(end)}
              >
                {m.notes_unchecked_next()}
              </Button>
            </div>
          )}
          {entries.slice(start, end).map(({ source, index, key, path, text, parent }, offset) => (
            <div key={key}>
              {(!offset || entries[start + offset - 1]?.source !== source) && (
                <h3 className="mt-3 border-t border-border pt-3 font-medium">
                  <span className="block text-xs text-muted-foreground">
                    {index + 1} · {source.date}
                  </span>
                  <bdi className="block truncate">
                    {Array.from(source.parts[0]?.text.trimStart().slice(0, 240).split('\n', 1)[0] ?? '')
                      .slice(0, 120)
                      .join('')}
                  </bdi>
                </h3>
              )}
              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1.5">
                <Checkbox
                  checked={input.chosen.has(key)}
                  className="mt-1 scroll-mt-40"
                  onCheckedChange={(checked) => {
                    const chosen = new Set(input.chosen);
                    if (checked) chosen.add(key);
                    else chosen.delete(key);
                    update({ ...input, chosen });
                  }}
                />
                <span className="min-w-0">
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {path}
                    {parent && (
                      <>
                        {' '}
                        · <bdi>{parent}</bdi>
                      </>
                    )}
                  </span>
                  <bdi className="text-base whitespace-pre-wrap">{text}</bdi>
                </span>
              </label>
            </div>
          ))}
        </>
      )}
    </>
  );
}

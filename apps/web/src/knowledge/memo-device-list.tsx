import { ArrowRight, ChevronRight, Search } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Input } from '@rezics/ui/shadcn/input';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { deviceCopy } from './memo-device-copy';
import { deviceEntries, readDeviceMemo, type DeviceEntry } from './memo-device-store';
import { memoPortableLimit } from './memo-portable-format';
import { knowledgeControl } from './workspace';

export type DeviceSelection = {
  entry: DeviceEntry;
  note: Extract<Awaited<ReturnType<typeof readDeviceMemo>>, { state: 'ready' }>;
};
type Props = {
  current: () => boolean;
  locale: string;
} & (
  | { open: (selection: DeviceSelection) => void; review?: never }
  | {
      review: (selection: DeviceSelection[]) => void;
      open?: never;
    }
);

function summary(entry: DeviceEntry, query: string, date: Intl.DateTimeFormat) {
  const first = entry.text.split('\n', 1)[0] ?? '';
  const hit = query ? entry.text.toLowerCase().indexOf(query) : -1;
  // Do not show a truncated copy of the heading as the start of a body match.
  const body = hit >= 24 && hit < first.length ? 0 : first.length;
  const start = Math.max(body, hit - 20);
  const excerpt = entry.text.slice(start, start + 240).trim();
  return (
    <span className="block min-w-0 flex-1 text-start text-sm [overflow-wrap:anywhere]">
      <span dir="auto" className="line-clamp-1 font-medium">
        {first || m.editor_behavior_spoiler()}
      </span>
      {excerpt && (
        <span dir="auto" className="line-clamp-2 font-normal">
          {start > body ? '…' : ''}
          {excerpt}
        </span>
      )}
      <span className="block text-xs font-normal text-muted-foreground">
        {date.format(entry.updated)}
        {entry.concealed && first && ' · ' + m.editor_behavior_spoiler()}
      </span>
    </span>
  );
}

/** The same on-demand, local list serves a guest opening one and a member reviewing a selection. */
export function DeviceList({ current, locale, open, review }: Props) {
  const copy = deviceCopy[getLocale()];
  const [result, setResult] = useState<Awaited<ReturnType<typeof deviceEntries>>>();
  const [request, setRequest] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<DeviceEntry[]>([]);
  const [page, setPage] = useState(1);
  const [input, setInput] = useState('');
  const active = useRef(false);
  const access = useRef(current);
  useLayoutEffect(() => {
    access.current = current;
  });
  useEffect(() => {
    let live = true;
    active.current = true;
    const valid = () => live && access.current();
    void deviceEntries(valid).then((value) => {
      if (valid()) setResult(value);
    });
    return () => {
      live = false;
      active.current = false;
    };
  }, [request]);
  const date = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' }), [locale]);
  const needle = input.trim().toLowerCase();
  const matches = useMemo(() => {
    if (result?.state !== 'ready') return [];
    return needle ? result.items.filter((item) => item.text.toLowerCase().includes(needle)) : result.items;
  }, [needle, result]);

  function reload() {
    setSelection([]);
    setResult(undefined);
    setError('');
    setPage(1);
    setRequest((value) => value + 1);
  }

  async function choose(items: DeviceEntry[]) {
    if (busy || !items.length || !current()) return;
    setBusy(true);
    const valid = () => active.current && access.current();
    const ready: DeviceSelection[] = [];
    for (const entry of items) {
      const note = await readDeviceMemo(entry, valid);
      if (!valid()) return;
      if (note.state !== 'ready') {
        setError(note.state === 'changed' ? copy.outdated : copy.unavailable);
        setBusy(false);
        return;
      }
      ready.push({ entry, note });
    }
    if (review) review(ready);
    else open(ready[0]!);
    setBusy(false);
  }

  if (!result) return <p role="status">{m.knowledge_private_preparing()}</p>;
  if (error || result.state !== 'ready')
    return (
      <div className="space-y-2">
        <p role="alert">{error || copy.unavailable}</p>
        <Button variant="outline" className={knowledgeControl} onClick={reload}>
          {m.knowledge_memo_refresh()}
        </Button>
      </div>
    );
  if (!result.items.length)
    return <p role="status">{result.skipped ? copy.skipped : review ? m.knowledge_memo_empty() : copy.empty}</p>;
  const start = (page - 1) * memoPortableLimit;
  return (
    <div className="min-w-0 space-y-3 text-sm">
      <label className="relative block">
        <Search
          aria-hidden
          className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          className="ui-touch-target ps-9"
          type="search"
          value={input}
          autoComplete="off"
          maxLength={128}
          spellCheck={false}
          aria-label={m.notes_workspace_search()}
          placeholder={m.notes_workspace_search()}
          disabled={busy}
          onChange={(event) => {
            setInput(event.target.value);
            setPage(1);
          }}
        />
      </label>
      {result.skipped && <p role="alert">{copy.skipped}</p>}
      {review && (
        <Button
          className={knowledgeControl}
          disabled={!selection.length || busy}
          onClick={() => void choose(selection)}
        >
          {copy.review} ({selection.length}) <ArrowRight aria-hidden />
        </Button>
      )}
      {!matches.length && <p role="status">{m.notes_workspace_no_matches()}</p>}
      <ul className="divide-y divide-border">
        {matches.slice(start, start + memoPortableLimit).map((entry) => {
          const checked = selection.includes(entry);
          const content = summary(entry, needle, date);
          return (
            <li key={entry.id} className="min-w-0">
              {review ? (
                <Field orientation="horizontal" className="items-center gap-2 ps-1">
                  <Checkbox
                    id={entry.id}
                    checked={checked}
                    disabled={busy || (!checked && selection.length >= memoPortableLimit)}
                    onCheckedChange={(value) =>
                      setSelection(value ? [...selection, entry] : selection.filter((item) => item !== entry))
                    }
                  />
                  <FieldLabel htmlFor={entry.id} className="min-h-11 min-w-0 flex-1 cursor-pointer py-3">
                    {content}
                  </FieldLabel>
                </Field>
              ) : (
                <Button
                  variant="ghost"
                  className="h-auto w-full justify-start gap-2 px-1 py-3 whitespace-normal"
                  disabled={busy}
                  onClick={() => void choose([entry])}
                >
                  {content}
                  <ChevronRight aria-hidden className="text-muted-foreground" />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(matches.length / memoPortableLimit)}
        disabled={busy}
        onPageChange={setPage}
        labels={{
          navigation: copy.open,
          previous: m.prq_previous(),
          next: m.prq_next(),
          page: (page) => m.library_window_number({ page }),
        }}
      />
    </div>
  );
}

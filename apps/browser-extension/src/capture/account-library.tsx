import type { Companion } from '@rezics/account-sync/companion';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ActionBar } from '@rezics/ui/toolbar';
import { ArrowLeft, ArrowRight, BookOpen, Expand, RefreshCw, Trash2 } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { decodeClip, readingCopy, writeAccountClip, type AccountClip, type AccountCopy } from './account-clip';
import { ClipSummary } from './list';
import { clipDates, clipTime } from './clip-time';
import { Reader } from './reader';
import { queuePlace } from './reading';
import { clipPageSize, matchingEntries } from './saved';

export type OpenCopy = { copy: AccountCopy; read?: boolean; start?: number };
const views = ['All clips', 'Read later', 'Highlights'] as const;

function entries(copy: AccountCopy, view: (typeof views)[number], term: string) {
  const item = readingCopy(copy);
  const filters = { highlights: view === 'Highlights', later: view === 'Read later' };
  const found = matchingEntries(item, term, filters);
  // Device search returns one page and an extra match. Follow that cursor for
  // clips with more marks than fit a page (up to 48), preserving equal passages.
  if (filters.highlights) {
    while (found.length < (item.highlights?.length ?? 0)) {
      const last = found.at(-1)?.highlight;
      if (!last) break;
      const more = matchingEntries(item, term, filters, [item.captured, item.id, last.start]);
      if (!more.length) break;
      found.push(...more);
    }
  }
  return found.map((entry) => ({ copy, entry }));
}

export function AccountShelf({
  account,
  owner,
  open,
  activeId,
  libraryOnly,
}: {
  account: Companion;
  owner: string;
  open: (next: OpenCopy) => void;
  activeId?: string;
  libraryOnly?: boolean;
}) {
  const editing = !!activeId;
  const [query, search] = useState('');
  const [view, show] = useState<(typeof views)[number]>('All clips');
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const wasEditing = useRef(editing);
  const copies = useMemo(
    () => Array.from(account.items, ([id, raw]) => ({ owner, id, raw, clip: decodeClip(id, raw) })),
    [owner, account.items],
  );
  const rows = useMemo(() => {
    const term = query.trim().toLowerCase();
    const date = (item: AccountCopy) =>
      Date.parse(view === 'Read later' && item.clip.reading ? item.clip.reading.added : item.clip.captured);
    return copies
      .toSorted((a, b) => date(b) - date(a) || a.id.localeCompare(b.id))
      .flatMap((copy) => entries(copy, view, term));
  }, [copies, query, view]);
  // Transferred clips keep the original capture date and may open on a later page.
  const [firstId] = useState(activeId);
  const [page, go] = useState(() =>
    Math.max(0, Math.floor(rows.findIndex((row) => row.entry.id === firstId) / clipPageSize)),
  );
  const restored = useRef<HTMLButtonElement>(null);
  const at = Math.min(page, Math.max(0, Math.ceil(rows.length / clipPageSize) - 1));
  const first = at * clipPageSize;
  const visible = rows.slice(first, first + clipPageSize);
  const dates = clipDates(
    visible.map(({ entry }) => entry),
    view === 'Read later',
  );
  useLayoutEffect(() => {
    if (wasEditing.current && !editing) {
      (trigger.current?.isConnected
        ? trigger.current
        : trigger.current
          ? heading.current
          : (restored.current ?? heading.current)
      )?.focus();
      trigger.current = null;
    }
    wasEditing.current = editing;
  }, [editing]);
  return (
    <section className="stack clip-library">
      <div className="row justify-between">
        <h1 tabIndex={-1} ref={heading}>
          Account clips
        </h1>
        <div className="row clip-files">
          {!libraryOnly && (
            <a
              href="./index.html?clips"
              target="_blank"
              rel="noreferrer noopener"
              className="clip-expand"
              aria-label="Open in tab"
              title="Open in tab"
            >
              <Expand aria-hidden />
              <span>Open in tab</span>
            </a>
          )}
          {account.enabled && (
            <Button
              className="ui-touch-target"
              variant="ghost"
              size="icon-sm"
              aria-label="Sync account clips"
              title="Sync account clips"
              onClick={account.sync}
            >
              <RefreshCw />
            </Button>
          )}
        </div>
      </div>
      {!account.enabled && <p role="status">Sync is off. Changes stay here until you turn it on for this account.</p>}
      {!copies.length ? (
        <>
          <p>Save a passage or article to your account from New clip in the side panel.</p>
          <p>Already saved something? Choose On this device, open a clip and review an account copy.</p>
        </>
      ) : (
        <>
          <Input
            type="search"
            aria-label="Search account clips"
            placeholder="Title, words, notes or tags"
            value={query}
            onChange={(e) => {
              go(0);
              search(e.target.value);
            }}
          />
          <div className="row">
            {views.map((value) => (
              <Button
                key={value}
                className="ui-control-sm"
                variant="ghost"
                size="sm"
                aria-pressed={view === value}
                onClick={() => {
                  go(0);
                  show(value);
                }}
              >
                {value}
              </Button>
            ))}
          </div>
          <p role="status">
            {rows.length
              ? first + 1 + '–' + Math.min(rows.length, first + clipPageSize) + ' of ' + rows.length
              : query.trim()
                ? 'No matches in ' + view + '. Try fewer words.'
                : view === 'Highlights'
                  ? 'Select words in an account clip to add a highlight.'
                  : 'Open a clip and choose Add to Read later.'}
          </p>
          <div>
            {visible.map(({ copy, entry }, index) => (
              <div className="listing" key={entry.id + ':' + (entry.highlight?.start ?? '')}>
                <Button
                  className="entry"
                  variant="ghost"
                  ref={entry.id === firstId ? restored : undefined}
                  onClick={(event) => {
                    trigger.current = event.currentTarget;
                    open({ copy, read: view !== 'All clips', start: entry.highlight?.start });
                  }}
                >
                  <ClipSummary item={entry} date={dates[index]} later={view === 'Read later'} />
                  <ArrowRight aria-hidden />
                </Button>
              </div>
            ))}
          </div>
          {rows.length > clipPageSize && (
            <div className="row justify-between">
              {[-1, 1].map((step) => (
                <Button
                  key={step}
                  size="sm"
                  variant="outline"
                  className="ui-control-sm"
                  disabled={at + step < 0 || first + step * clipPageSize >= rows.length}
                  onClick={() => {
                    go(at + step);
                    heading.current?.focus();
                  }}
                >
                  {step < 0 ? 'Previous' : 'Next'}
                </Button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

export function AccountEditor({
  account,
  initial,
  close,
  webOrigin,
}: {
  account: Companion;
  initial: OpenCopy;
  close: () => void;
  webOrigin: string;
}) {
  const [base, setBase] = useState(initial.copy);
  const [value, set] = useState(initial.copy.clip);
  const [start, highlight] = useState(initial.start);
  const [reader, read] = useState(!!initial.read);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [confirm, ask] = useState<'delete' | 'discard' | 'latest'>();
  const latest = account.items.get(base.id);
  const changed = latest !== base.raw;
  const dirty = value !== base.clip;
  const warning = changed
    ? latest
      ? 'This clip changed elsewhere. Open the latest copy or save your version separately.'
      : 'This clip was removed. You can still save this version separately.'
    : '';
  function replace(next: AccountCopy) {
    setBase(next);
    set(next.clip);
    fail('');
    ask(undefined);
  }
  async function save(next: AccountClip, separate = false) {
    wait(true);
    fail('');
    try {
      replace(await writeAccountClip(account, next, separate ? undefined : base));
      return true;
    } catch (problem) {
      fail(problem instanceof Error ? problem.message : 'Could not save account clip.');
      return false;
    } finally {
      wait(false);
    }
  }
  async function remove() {
    ask(undefined);
    wait(true);
    try {
      if (!(await account.save(base.id, base.raw, null))) throw Error();
      close();
    } catch {
      fail('Could not delete this clip. Reopen the latest copy and try again.');
    } finally {
      wait(false);
    }
  }
  if (reader)
    return (
      <Reader
        item={readingCopy(base)}
        webOrigin={webOrigin}
        initialStart={start}
        busy={busy}
        error={error || warning}
        back={close}
        backLabel="Account clips"
        edit={() => {
          read(false);
          fail('');
          window.scrollTo(0, 0);
        }}
        saveMarks={(highlights) => save({ ...value, highlights })}
        saveSeparate={changed ? (highlights) => save({ ...value, highlights }, true) : undefined}
        move={(reading) => save({ ...value, reading })}
      />
    );
  return (
    <div className="stack clip-editor">
      <header className="clip-status">
        <ActionBar className="justify-between" label="Account clip">
          <Button
            size="sm"
            className="ui-control-sm"
            variant="ghost"
            autoFocus
            disabled={busy}
            onClick={() => (dirty ? ask('discard') : close())}
          >
            <ArrowLeft aria-hidden /> Account clips
          </Button>
          {changed ? (
            <Button className="ui-control-sm" size="sm" disabled={busy} onClick={() => void save(value, true)}>
              Save separately
            </Button>
          ) : dirty ? (
            <Button
              className="ui-control-sm"
              size="sm"
              disabled={busy || !value.title.trim()}
              onClick={() => void save(value)}
            >
              Save changes
            </Button>
          ) : (
            <span className="clip-saved" role="status">
              {account.enabled ? 'Account copy' : 'Sync off'}
            </span>
          )}
        </ActionBar>
        {warning && (
          <div className="notice stack" role="alert">
            {warning}
            {latest && (
              <Button
                className="ui-control-sm"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  dirty ? ask('latest') : replace({ ...base, raw: latest, clip: decodeClip(base.id, latest) })
                }
              >
                Open latest
              </Button>
            )}
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        {confirm && (
          <div
            className="notice stack"
            onKeyDown={(e) => {
              if (e.key === 'Escape') ask(undefined);
            }}
          >
            <p>
              {confirm === 'delete'
                ? 'Delete “' +
                  base.clip.title +
                  '” with its highlights, notes and place from this account? The change follows sync. Device originals stay intact.'
                : 'Discard your unsaved changes?'}
            </p>
            <div className="row">
              <Button autoFocus size="sm" className="ui-control-sm" variant="outline" onClick={() => ask(undefined)}>
                Cancel
              </Button>
              <Button
                size="sm"
                className="ui-control-sm"
                variant="destructive"
                disabled={busy || (confirm === 'delete' && changed) || (confirm === 'latest' && !latest)}
                onClick={() =>
                  confirm === 'delete'
                    ? void remove()
                    : confirm === 'latest' && latest
                      ? replace({ ...base, raw: latest, clip: decodeClip(base.id, latest) })
                      : close()
                }
              >
                {confirm === 'delete' ? 'Delete' : confirm === 'latest' ? 'Discard and open latest' : 'Discard'}
              </Button>
            </div>
          </div>
        )}
      </header>
      <fieldset disabled={busy || !!confirm} className="stack">
        <div className="clip-source">
          <h1 dir="auto">{base.clip.title}</h1>
          <small>
            {clipTime(base.clip.captured)} · {value.highlights.length} highlights
          </small>
        </div>
        <div className="row">
          <Button
            size="sm"
            className="ui-control-sm"
            disabled={dirty}
            onClick={() => {
              highlight(undefined);
              read(true);
            }}
          >
            <BookOpen aria-hidden />
            {value.reading && !value.reading.finished ? 'Resume reading' : 'Read saved copy'}
          </Button>
          <Button
            size="sm"
            className="ui-control-sm"
            variant="outline"
            disabled={dirty || changed}
            onClick={() => void save({ ...value, reading: value.reading ? undefined : queuePlace() })}
          >
            {value.reading ? 'Remove from Read later' : 'Add to Read later'}
          </Button>
        </div>
        <p className="clip-excerpt" dir="auto">
          {value.text.slice(0, 240)}
          {value.text.length > 240 ? '…' : ''}
        </p>
        <label className="field">
          Title
          <Input value={value.title} maxLength={512} onChange={(e) => set({ ...value, title: e.target.value })} />
        </label>
        <label className="field">
          Private annotation
          <Textarea
            value={value.note}
            maxLength={32_768}
            rows={3}
            onChange={(e) => set({ ...value, note: e.target.value })}
          />
        </label>
        <label className="field">
          Tags
          <Input value={value.tags} maxLength={256} onChange={(e) => set({ ...value, tags: e.target.value })} />
        </label>
        <small>
          {account.enabled
            ? 'Changes follow this account. The source address stays out.'
            : 'Sync is off. Changes follow this account when you turn it back on.'}
        </small>
        {!changed && (
          <Button size="sm" className="ui-control-sm" variant="outline" disabled={dirty} onClick={() => ask('delete')}>
            <Trash2 aria-hidden /> Delete account clip
          </Button>
        )}
      </fieldset>
    </div>
  );
}

import { useDeviceVersion } from './device-changes';
import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { SelectionBar } from '@rezics/ui/selection-bar';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ClipboardPaste,
  FileUp,
  HardDrive,
  Search,
  Trash2,
} from 'lucide-react';
import type { ConversationFormat, ConversationImport } from '@rezics/conversation-export';
import { identify, matchesSaved, recordDetails, type Summary, type RecordItem } from './library-store';
import { useConversations } from './conversation-services';
import { formats } from './bundle';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Check, Warnings, toggle } from './controls';
import { Comparison, Review, type ReviewStart } from './review';
import { WebLinks } from './providers';

type Visit =
  | { type: 'review'; item: ConversationImport; start?: ReviewStart }
  | { type: 'compare'; items: ConversationImport[] };
const sources = [
  { value: 'exchange', label: 'Question and answer' },
  { value: 'assistant', label: 'Answer only' },
  { value: 'structured', label: 'JSON, JSONL or speaker Markdown' },
] as const;
const applications = ['ChatGPT', 'Gemini', 'Claude', 'DeepSeek', 'Grok', 'Perplexity', 'Google AI Studio', 'Other'].map(
  (value) => ({ value, label: value }),
);
function ImportBox({
  read,
  busy,
}: {
  read: (files: File[], provider?: 'perplexity', pastedFrom?: string) => void;
  busy: boolean;
}) {
  const [mode, select] = useState<(typeof sources)[number]['value']>('exchange');
  const [question, ask] = useState(''),
    [text, answer] = useState('');
  const [provider, setProvider] = useState('ChatGPT');
  const [perplexity, mark] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { selectFiles } = useConversations();
  function choose(files?: File[]) {
    if (busy || !input.current) return;
    const source = perplexity ? 'perplexity' : undefined;
    const selected = selectFiles(input.current, files, source);
    if (selected) read(selected, source);
  }
  function paste() {
    // Keep literal headings inside a pasted answer from creating new speakers.
    if (mode === 'structured') return read([new File([text], 'conversation.txt')]);
    const messages = [
      ...(mode === 'exchange' ? [{ role: 'user', content: question }] : []),
      { role: 'assistant', name: provider, content: text },
    ];
    read(
      [
        new File(
          [
            JSON.stringify({
              title: Array.from(question.trim() && mode === 'exchange' ? question : provider)
                .slice(0, 120)
                .join(''),
              messages,
            }),
          ],
          'paste.json',
        ),
      ],
      undefined,
      provider,
    );
  }
  return (
    <section className="stack">
      <div
        className="drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          choose(Array.from(e.dataTransfer.files));
        }}
      >
        <FileUp size={26} aria-hidden />
        <h1>Bring a conversation</h1>
        <p>
          Drop ChatGPT or Gemini exports here.
          <br />
          ZIP, JSON, JSONL, HTML and Markdown
        </p>
        <Input
          ref={input}
          type="file"
          className="hidden"
          accept=".zip,.json,.jsonl,.html,.htm,.md,.markdown,.txt"
          multiple
          aria-label="Conversation files"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            choose(files);
          }}
        />
        <Check checked={perplexity} set={mark}>
          Treat Markdown as a Perplexity answer
        </Check>
        <Button className="ui-control" onClick={() => choose()}>
          Choose files
        </Button>
        <small>Processed on this device</small>
      </div>
      <NativeDisclosure
        label={
          <span className="inline-flex items-center gap-2">
            <ClipboardPaste size={16} />
            Paste a conversation
          </span>
        }
      >
        <div className="stack">
          <ChoiceField label="Input" items={sources} value={mode} onValueChange={select} />
          {mode !== 'structured' && (
            <ChoiceField label="Application" items={applications} value={provider} onValueChange={setProvider} />
          )}
          {mode === 'exchange' && (
            <label className="field">
              Question
              <Textarea value={question} onChange={(e) => ask(e.target.value)} />
            </label>
          )}
          <label className="field">
            {mode === 'structured' ? 'Conversation' : 'Answer'}
            <Textarea
              value={text}
              rows={6}
              onChange={(e) => answer(e.target.value)}
              placeholder={mode === 'structured' ? '## User\n…\n## Assistant\n…' : ''}
            />
          </label>
          <Button
            className="ui-control"
            disabled={!text.trim() || (mode === 'exchange' && !question.trim())}
            onClick={paste}
          >
            Read paste
          </Button>
        </div>
      </NativeDisclosure>
      <NativeDisclosure label="How do I get an export?">
        <WebLinks />
      </NativeDisclosure>
    </section>
  );
}

export function Library({ initialVisit, active = true }: { initialVisit?: Visit; active?: boolean }) {
  const { listSaved, observeSaved, loadSaved, updateSaved, takeSavedId, readFiles, bundleFiles, download } =
    useConversations();
  const changes = useDeviceVersion('conversations', observeSaved);
  const checked = useRef(0);
  const [loaded, setLoaded] = useState(false);
  const [readError, setReadError] = useState(false);
  const [local, setLocal] = useState<Summary[]>([]);
  const [session, setSession] = useState(new Map<string, RecordItem>());
  const [warnings, warn] = useState<string[]>([]);
  const [status, say] = useState(''),
    [error, fail] = useState('');
  const [busy, wait] = useState(false);
  const [canCancel, cancellable] = useState(false);
  const [query, search] = useState('');
  const [offset, page] = useState(0);
  const [selected, choose] = useState(new Set<string>());
  const [managing, showSelected] = useState(false);
  const [selectedOffset, selectedPage] = useState(0);
  const manageButton = useRef<HTMLButtonElement>(null);
  const compareButton = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement>(null);
  const listEntry = useRef<HTMLButtonElement>(null);
  const listTitle = useRef<HTMLHeadingElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);
  function changeSelection(ids: Set<string>) {
    fail('');
    confirm(false);
    choose(ids);
    if (!ids.size) showSelected(false);
  }
  const [importing, showImport] = useState(false);
  const [returnId, setReturnId] = useState('');
  const [visit, open] = useState(initialVisit);
  const [format, setFormat] = useState<ConversationFormat>('json');
  const [media, include] = useState(false);
  useEffect(() => include(false), [selected]);
  const [confirmRemove, confirm] = useState(false);
  const current = useRef<AbortController | null>(null);
  // A temporary import can be saved independently in another view. It
  // stays temporary here until kept or discarded, even during confirmation.
  const saved = new Set(local.filter((row) => !session.has(row.id)).map((row) => row.id));
  const rows = new Map<string, Summary>([...session, ...local.map((row) => [row.id, row] as const)]);
  const term = query.trim().toLowerCase();
  const match = (row: Summary) => matchesSaved(row, term);
  const matches = Array.from(rows.values()).filter(match);
  const picked = [...selected].map((id) => rows.get(id)!);
  const temporary = picked.filter((row) => session.has(row.id));
  const stored = picked.filter((row) => saved.has(row.id));
  const filtered = managing ? picked : matches;
  const matchingCount = matches.filter((row) => selected.has(row.id)).length;
  const outside = selected.size - matchingCount;
  const position = managing ? selectedOffset : offset;
  const setPosition = managing ? selectedPage : page;
  const index = returnId && !visit ? filtered.findIndex((row) => row.id === returnId) : -1;
  const firstRow = index >= 0 ? index : Math.min(position, Math.max(0, filtered.length - 1));
  const start = Math.floor(firstRow / 25) * 25;
  useLayoutEffect(() => {
    if (error) problem.current?.focus();
  }, [error]);
  useLayoutEffect(() => {
    if (loaded && !busy && !visit && returnId) {
      setPosition(start);
      listEntry.current?.focus();
      setReturnId('');
    }
  }, [loaded, busy, visit, returnId, setPosition, start]);
  async function act(operation: (signal: AbortSignal) => Promise<void>, cancelable = false) {
    if (current.current) return;
    const control = new AbortController();
    current.current = control;
    fail('');
    say('');
    wait(true);
    confirm(false);
    cancellable(cancelable);
    try {
      await operation(control.signal);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to complete this operation.');
    } finally {
      wait(false);
      current.current = null;
    }
  }
  function reconcile(all: Summary[]) {
    const ids = new Set(all.map((row) => row.id));
    const remaining = new Set([...selected].filter((id) => ids.has(id) || session.has(id)));
    if (remaining.size !== selected.size) changeSelection(remaining);
    setLocal(all);
    setReadError(false);
  }
  const updateInventory = useEffectEvent(reconcile);

  useEffect(() => {
    if (!active || !loaded || busy || visit || changes === checked.current) return;
    const controller = new AbortController();
    void listSaved(controller.signal).then(
      (all) => {
        if (controller.signal.aborted) return;
        checked.current = changes;
        updateInventory(all);
      },
      () => {
        if (controller.signal.aborted) return;
        checked.current = changes;
        setReadError(true);
      },
    );
    return () => controller.abort();
  }, [active, loaded, busy, visit, changes, listSaved]);

  async function refresh(signal: AbortSignal) {
    try {
      const all = await listSaved(signal);
      checked.current = changes;
      reconcile(all);
    } catch {
      setReadError(true);
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => () => current.current?.abort(), []);
  useEffect(() => {
    // Only the full library needs the selection inventory. A saved link opens one record.
    if (!active || visit || loaded) return;
    void act(async (signal) => {
      const id = await takeSavedId();
      if (!id) return refresh(signal);
      try {
        const item = await loadSaved(id);
        setReturnId(id);
        open({ type: 'review', item });
      } catch (error) {
        await refresh(signal);
        throw error;
      }
    });
  }, [active, loaded, visit]);
  async function save(items: RecordItem[]) {
    const additions = items.map((row) => ({ ...row, savedAt: Date.now() }));
    await updateSaved(additions, []);
    const ids = new Set(additions.map((row) => row.id));
    const summaries = additions.map(({ item, ...row }) => row);
    setLocal((old) => [...summaries, ...old.filter((row) => !ids.has(row.id))]);
    setSession((old) => new Map([...old].filter(([id]) => !ids.has(id))));
    say('Saved on this device.');
  }
  async function saveCopy(item: ConversationImport) {
    const row = await identify(item);
    await save([row]);
    return () => {
      if (!match(row)) search('');
      showSelected(false);
      setReturnId(row.id);
      open(undefined);
    };
  }
  async function get(id: string) {
    return session.get(id)?.item ?? loadSaved(id);
  }
  async function takeSelection(signal: AbortSignal) {
    const items = [];
    let bytes = 0;
    for (const id of selected) {
      signal.throwIfAborted();
      const row = rows.get(id);
      if (!row) throw new Error('A selected conversation was removed. Check your selection.');
      bytes += row.size;
      if (bytes > 128 * 1024 * 1024) throw new Error('Select at most 128 MiB at once.');
      items.push(await get(id));
    }
    return items;
  }
  function read(files: File[], provider?: 'perplexity', pastedFrom?: string) {
    if (!files.length) return;
    void act(async (signal) => {
      warn([]);
      const data = await readFiles({ type: 'import', files, provider }, signal);
      if (pastedFrom && data.items.length === 1) data.items[0]!.conversation.source = pastedFrom + ' (pasted)';
      warn(data.warnings);
      if (!data.items.length) throw new Error('No supported conversations found. Check the export guide.');
      const next = new Map(session);
      let duplicates = 0;
      let lastId = '';
      let size = Array.from(next.values()).reduce((n, r) => n + r.size, 0);
      for (const item of data.items) {
        signal.throwIfAborted();
        const row = await identify(item);
        lastId = row.id;
        if (next.has(row.id) || saved.has(row.id)) {
          duplicates++;
          continue;
        }
        size += row.size;
        if (size > 128 * 1024 * 1024)
          throw new Error('Save or remove earlier imports first. Each view can hold 128 MiB of unsaved conversations.');
        next.set(row.id, row);
      }
      setSession(next);
      showImport(false);
      search('');
      page(0);
      changeSelection(new Set());
      say(data.items.length - duplicates + ' imported · ' + duplicates + ' already here');
      if (data.items.length > 1 || data.warnings.length) requestAnimationFrame(() => listTitle.current?.focus());
      if (data.items.length === 1 && !data.warnings.length) {
        setReturnId(lastId);
        open({ type: 'review', item: data.items[0]! });
      }
    }, true);
  }
  function compare() {
    void act(async (signal) => open({ type: 'compare', items: await takeSelection(signal) }));
  }

  async function removeSelection() {
    // A matching temporary import might have been saved separately in another tab.
    if (stored.length) {
      try {
        await updateSaved(
          [],
          stored.map((row) => row.id),
        );
      } catch {
        throw new Error('Couldn’t delete the saved records. Your selection is still here. Try Remove again.');
      }
    }
    setLocal(local.filter((row) => !selected.has(row.id) || session.has(row.id)));
    setSession(new Map([...session].filter(([id]) => !selected.has(id))));
    changeSelection(new Set());
    say(stored.length ? 'Removed from this device.' : 'Temporary imports discarded.');
    requestAnimationFrame(() => listTitle.current?.focus());
  }
  function cancelRemoval() {
    confirm(false);
    requestAnimationFrame(() => removeButton.current?.focus());
  }
  function leaveSelection(clear = false) {
    fail('');
    confirm(false);
    showSelected(false);
    if (clear) choose(new Set());
    requestAnimationFrame(() => (clear ? listTitle.current : manageButton.current)?.focus());
  }
  if (visit?.type === 'review')
    return <Review initial={visit.item} start={visit.start} back={() => open(undefined)} save={saveCopy} />;
  if (visit?.type === 'compare')
    return (
      <Comparison
        items={visit.items}
        back={() => {
          open(undefined);
          requestAnimationFrame(() => (compareButton.current ?? listTitle.current)?.focus());
        }}
        save={saveCopy}
      />
    );
  return (
    <div className="stack">
      {busy && (
        <div role="status" className="row">
          Working locally…{' '}
          {canCancel && (
            <Button className="ui-control" variant="outline" onClick={() => current.current?.abort()}>
              Cancel file operation
            </Button>
          )}
        </div>
      )}
      {error && (
        <p ref={problem} tabIndex={-1} role="alert">
          {error}
        </p>
      )}
      {readError && (
        <div className="row">
          <p role="alert">Could not read saved conversations.</p>
          <Button variant="outline" size="sm" disabled={busy} onClick={() => void act(refresh)}>
            Retry reading conversations
          </Button>
        </div>
      )}
      {!managing && (
        <>
          {status && <p role="status">{status}</p>}
          <Warnings items={warnings} />
        </>
      )}
      <fieldset
        disabled={busy}
        className="stack min-w-0"
        onKeyDown={(e) => {
          if (managing && e.key === 'Escape' && !busy) {
            if (confirmRemove) cancelRemoval();
            else leaveSelection();
          }
        }}
      >
        {!managing && (
          <h2 ref={listTitle} tabIndex={-1}>
            Conversations · {matches.length}
          </h2>
        )}
        {!!rows.size && !managing && (
          <Button
            size="sm"
            className="ui-control-sm w-full justify-start"
            variant="outline"
            aria-expanded={importing}
            onClick={() => showImport(!importing)}
          >
            <ChevronDown className={importing ? 'rotate-180' : ''} />
            Import
          </Button>
        )}
        <div hidden={managing || (!!rows.size && !importing)}>
          <ImportBox read={read} busy={busy} />
        </div>
        {!rows.size && <p>Imported conversations appear here. Choose which ones to keep after closing Connect.</p>}
        {!!rows.size && (
          <>
            {!managing && (
              <>
                <label className="search">
                  <Search size={16} />
                  <Input
                    type="search"
                    aria-label="Search by title or source"
                    placeholder="Search by title or source"
                    value={query}
                    onChange={(e) => {
                      search(e.target.value);
                      page(0);
                    }}
                  />
                </label>
                {matches.length > 1 && (
                  <Check
                    checked={matches.length === matchingCount}
                    set={(yes) => {
                      const ids = new Set(selected);
                      for (const row of matches) {
                        if (yes) ids.add(row.id);
                        else ids.delete(row.id);
                      }
                      changeSelection(ids);
                    }}
                  >
                    Select all {matches.length}
                    {term && ' matches'}
                  </Check>
                )}
                {!!selected.size && (
                  <SelectionBar
                    ariaLabel="Selected conversations"
                    count={selected.size}
                    label={(count) => (
                      <>
                        <strong>{count} selected</strong>
                        {outside > 0 && <small>{outside} outside search</small>}
                      </>
                    )}
                    bottomOffset="auto"
                    actions={null}
                    moreLabel="More actions"
                    primaryAction={
                      <>
                        {selected.size === 2 && (
                          <Button
                            size="sm"
                            className="ui-control-sm"
                            variant="outline"
                            ref={compareButton}
                            onClick={compare}
                          >
                            Compare
                          </Button>
                        )}
                        <Button
                          size="sm"
                          className="ui-control-sm"
                          ref={manageButton}
                          onClick={() => {
                            selectedPage(0);
                            showSelected(true);
                            window.scrollTo(0, 0);
                          }}
                        >
                          Manage
                        </Button>
                      </>
                    }
                    cancelLabel="Clear"
                    onCancel={() => leaveSelection(true)}
                  />
                )}
              </>
            )}
            {managing && (
              <section className="stack record-management">
                <div className="row">
                  <Button
                    className="ui-control-sm"
                    autoFocus={!returnId}
                    size="sm"
                    variant="ghost"
                    onClick={() => leaveSelection()}
                  >
                    <ArrowLeft /> List
                  </Button>
                  <h2 className="grow">{selected.size} selected</h2>
                  <Button
                    className="ui-control-sm"
                    size="sm"
                    variant="ghost"
                    aria-label="Clear selection"
                    onClick={() => leaveSelection(true)}
                  >
                    Clear
                  </Button>
                </div>
                {confirmRemove ? (
                  <div className="stack box">
                    {!!stored.length && (
                      <p>
                        Delete {stored.length} saved {stored.length === 1 ? 'conversation' : 'conversations'} and any
                        original files from this browser profile?
                      </p>
                    )}
                    {!!temporary.length && (
                      <p>
                        Discard {temporary.length} temporary {temporary.length === 1 ? 'import' : 'imports'} from this
                        view?
                      </p>
                    )}
                    <div className="row">
                      <Button className="ui-control" autoFocus variant="outline" onClick={cancelRemoval}>
                        Cancel
                      </Button>
                      <Button className="ui-control" variant="destructive" onClick={() => void act(removeSelection)}>
                        {stored.length
                          ? temporary.length
                            ? 'Delete and discard'
                            : 'Delete saved'
                          : 'Discard temporary'}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="row record-changes">
                      {!!temporary.length && (
                        <Button
                          className="ui-control"
                          variant="outline"
                          onClick={() =>
                            void act(async () => {
                              await save(temporary.map((row) => session.get(row.id)!));
                              if (!temporary.some(match)) search('');
                              changeSelection(new Set());
                              setReturnId((temporary.find(match) ?? temporary[0]!).id);
                            })
                          }
                        >
                          <HardDrive />
                          Keep {temporary.length} locally
                        </Button>
                      )}
                      {selected.size === 2 && (
                        <Button className="ui-control" variant="outline" ref={compareButton} onClick={compare}>
                          Compare
                        </Button>
                      )}
                      <Button className="ui-control" ref={removeButton} variant="ghost" onClick={() => confirm(true)}>
                        <Trash2 />
                        Remove
                      </Button>
                    </div>
                    <NativeDisclosure className="record-export" label="Export complete conversations">
                      <div className="stack">
                        <p>
                          Includes all messages, branches and metadata in each selected record. Open a record first to
                          make a redacted copy or excerpt.
                        </p>
                        <ChoiceField label="Bundle format" items={formats} value={format} onValueChange={setFormat} />
                        <Check checked={media} set={include}>
                          Include original files where available
                        </Check>
                        <Button
                          className="ui-control"
                          onClick={() =>
                            void act(async (signal) => {
                              const items = await takeSelection(signal);
                              signal.throwIfAborted();
                              download(
                                'conversations.zip',
                                await bundleFiles({ type: 'bundle', items, format, media }, signal),
                              );
                            }, true)
                          }
                        >
                          <Archive />
                          Export ZIP
                        </Button>
                      </div>
                    </NativeDisclosure>
                  </>
                )}
              </section>
            )}
            <div>
              {filtered.slice(start, start + 25).map((row) => (
                <div className="listing record-row" data-selected={selected.has(row.id)} key={row.id}>
                  <Check
                    checked={selected.has(row.id)}
                    set={() => {
                      if (managing && selected.size === 1) leaveSelection(true);
                      else changeSelection(toggle(selected, row.id));
                    }}
                  >
                    <span className="sr-only">
                      Select {row.title} · {recordDetails(row)} · {saved.has(row.id) ? 'Saved' : 'Temporary'}
                    </span>
                  </Check>
                  <Button
                    variant="ghost"
                    className="entry"
                    ref={returnId === row.id ? listEntry : undefined}
                    onClick={() =>
                      void act(async () => {
                        const item = await get(row.id);
                        confirm(false);
                        setReturnId(row.id);
                        open({ type: 'review', item });
                      })
                    }
                  >
                    <span className="min-w-0">
                      <strong dir="auto">{row.title}</strong>
                      <small>
                        {recordDetails(row)} · {saved.has(row.id) ? 'Saved' : 'Temporary'}
                      </small>
                    </span>
                    <ArrowRight />
                  </Button>
                </div>
              ))}
              {!filtered.length && <p>No matching titles or sources.</p>}
            </div>
            <OffsetPageNavigation
              label="Conversations"
              size={25}
              offset={start}
              onOffsetChange={(next) => {
                setPosition(next);
                setReturnId(filtered[next]!.id);
              }}
              total={filtered.length}
            />
          </>
        )}
      </fieldset>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Archive, ArrowRight, ClipboardPaste, FileUp, HardDrive, RefreshCw, Search, Trash2 } from 'lucide-react';
import type { ConversationFormat, ConversationImport } from '@rezics/conversation-export';
import { identify, type Summary, type RecordItem } from './library-store';
import { useConversations } from './conversation-services';
import { formats } from './bundle';
import { Check, Choice, Pager, Warnings, toggle } from './controls';
import { Comparison, Review, type ReviewStart } from './review';
import { WebLinks } from './providers';

type Visit =
  | { type: 'review'; item: ConversationImport; start?: ReviewStart }
  | { type: 'compare'; items: ConversationImport[] };
const sources = {
  exchange: 'Question and answer',
  assistant: 'Answer only',
  structured: 'JSON, JSONL or speaker Markdown',
};
function ImportBox({
  read,
  busy,
}: {
  read: (files: File[], provider?: 'perplexity', pastedFrom?: string) => void;
  busy: boolean;
}) {
  const [mode, select] = useState<keyof typeof sources>('exchange');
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
        <Button onClick={() => choose()}>Choose files</Button>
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
          <Choice label="Input" options={sources} value={mode} set={select} />
          {mode !== 'structured' && (
            <Choice
              label="Application"
              options={{
                ChatGPT: 'ChatGPT',
                Gemini: 'Gemini',
                Claude: 'Claude',
                DeepSeek: 'DeepSeek',
                Grok: 'Grok',
                Perplexity: 'Perplexity',
                'Google AI Studio': 'Google AI Studio',
                Other: 'Other',
              }}
              value={provider}
              set={setProvider}
            />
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
          <Button disabled={!text.trim() || (mode === 'exchange' && !question.trim())} onClick={paste}>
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

export function Library({ initialVisit }: { initialVisit?: Visit }) {
  const { listSaved, loadSaved, updateSaved, takeSavedId, readFiles, bundleFiles, download } = useConversations();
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
  const [importing, showImport] = useState(false);
  const [returnId, setReturnId] = useState('');
  const [visit, open] = useState(initialVisit);
  useEffect(() => {
    if (!visit) setReturnId('');
  }, [visit]);
  const [format, setFormat] = useState<ConversationFormat>('json');
  const [media, include] = useState(false);
  useEffect(() => include(false), [selected]);
  const [confirmRemove, confirm] = useState(false);
  const current = useRef<AbortController | null>(null);
  const saved = new Set(local.map((row) => row.id));
  const rows = new Map<string, Summary>([...session, ...local.map((row) => [row.id, row] as const)]);
  const filtered = Array.from(rows.values()).filter((r) =>
    (r.title + ' ' + r.source).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const start = offset >= filtered.length ? 0 : offset;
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
  async function refresh() {
    const all = await listSaved();
    setLocal(all);
    const ids = new Set(all.map((s) => s.id));
    setSession((old) => new Map([...old].filter(([id]) => !ids.has(id))));
    choose(new Set());
  }
  useEffect(() => {
    void act(async () => {
      await refresh();
      const id = takeSavedId();
      if (id) open({ type: 'review', item: await loadSaved(id) });
    });
    return () => current.current?.abort();
  }, []);
  async function save(items: RecordItem[]) {
    await updateSaved(items, []);
    await refresh();
    say('Saved on this device.');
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
      if (!row) throw new Error('Refresh and select again.');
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
      let size = Array.from(next.values()).reduce((n, r) => n + r.size, 0);
      for (const item of data.items) {
        signal.throwIfAborted();
        const row = await identify(item);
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
      search('');
      page(0);
      choose(new Set());
      say(data.items.length - duplicates + ' imported · ' + duplicates + ' already here');
      if (data.items.length === 1 && !data.warnings.length) open({ type: 'review', item: data.items[0]! });
    }, true);
  }
  if (visit?.type === 'review')
    return (
      <Review
        initial={visit.item}
        start={visit.start}
        back={() => open(undefined)}
        save={async (item) => save([await identify(item)])}
      />
    );
  if (visit?.type === 'compare')
    return (
      <Comparison
        items={visit.items}
        back={() => open(undefined)}
        save={async (item) => save([await identify(item)])}
      />
    );
  return (
    <div className="stack">
      {busy && (
        <div role="status" className="row">
          Working locally…{' '}
          {canCancel && (
            <Button variant="outline" onClick={() => current.current?.abort()}>
              Cancel file operation
            </Button>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      <Warnings items={warnings} />
      <fieldset disabled={busy} className="stack min-w-0">
        <div className="row">
          <h2 className="grow">Conversations · {filtered.length}</h2>
          {!!rows.size && (
            <Button size="sm" variant="outline" aria-expanded={importing} onClick={() => showImport(!importing)}>
              Import
            </Button>
          )}
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Refresh locally saved items"
            onClick={() => void act(refresh)}
          >
            <RefreshCw />
          </Button>
        </div>
        <div hidden={!!rows.size && !importing}>
          <ImportBox read={read} busy={busy} />
        </div>
        {!rows.size && <p>Imported conversations appear here. Choose which ones to keep after closing Connect.</p>}
        {!!rows.size && (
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
                  choose(new Set());
                  confirm(false);
                }}
              />
            </label>
            {!!filtered.length && (
              <div className="row justify-between">
                <Check
                  checked={filtered.length === selected.size}
                  set={(yes) => {
                    choose(new Set(yes ? filtered.map((r) => r.id) : []));
                    confirm(false);
                  }}
                >
                  {filtered.length === 1 ? 'Select conversation' : 'Select all ' + filtered.length}
                </Check>
                {!!selected.size && <small>{selected.size} selected</small>}
              </div>
            )}
            {!!selected.size && (
              <section className="box stack">
                <NativeDisclosure label="Export complete conversations">
                  <div className="stack">
                    <p>
                      Includes all messages and original metadata. Open one conversation to redact or select a branch.
                    </p>
                    <Choice label="Bundle format" options={formats} value={format} set={setFormat} />
                    <Check checked={media} set={include}>
                      Include original media where available
                    </Check>
                    <Button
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
                <div className="row">
                  {[...selected].some((id) => session.has(id)) && (
                    <Button
                      variant="outline"
                      onClick={() => void act(() => save([...selected].flatMap((id) => session.get(id) ?? [])))}
                    >
                      <HardDrive />
                      Keep locally
                    </Button>
                  )}
                  {selected.size === 2 && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        void act(async (signal) => open({ type: 'compare', items: await takeSelection(signal) }))
                      }
                    >
                      Compare
                    </Button>
                  )}
                  <Button variant="ghost" onClick={() => confirm(!confirmRemove)}>
                    <Trash2 />
                    Remove
                  </Button>
                </div>
                {confirmRemove && (
                  <>
                    <p>
                      Delete {selected.size} selected conversations and their media from this browser profile and this
                      view?
                    </p>
                    <div className="row">
                      <Button
                        variant="destructive"
                        onClick={() =>
                          void act(async () => {
                            await updateSaved([], Array.from(selected));
                            setSession(new Map([...session].filter(([id]) => !selected.has(id))));
                            await refresh();
                            say('Removed from this device.');
                          })
                        }
                      >
                        Delete selected
                      </Button>
                      <Button variant="outline" onClick={() => confirm(false)}>
                        Cancel
                      </Button>
                    </div>
                  </>
                )}
              </section>
            )}
            <div>
              {filtered.slice(start, start + 25).map((row) => (
                <div className="listing" key={row.id}>
                  <Check
                    checked={selected.has(row.id)}
                    set={() => {
                      choose(toggle(selected, row.id));
                      confirm(false);
                    }}
                  >
                    <span className="sr-only">Select {row.title}</span>
                  </Check>
                  <Button
                    variant="ghost"
                    className="entry"
                    autoFocus={returnId === row.id}
                    onClick={() =>
                      void act(async () => {
                        const item = await get(row.id);
                        setReturnId(row.id);
                        open({ type: 'review', item });
                      })
                    }
                  >
                    <span className="min-w-0">
                      <strong dir="auto">{row.title}</strong>
                      <small>
                        {row.source} · {row.count} {row.count === 1 ? 'message' : 'messages'} ·{' '}
                        {saved.has(row.id) ? 'Saved' : 'Temporary'}
                      </small>
                    </span>
                    <ArrowRight />
                  </Button>
                </div>
              ))}
              {!filtered.length && <p>No matching titles or sources.</p>}
            </div>
            <Pager start={start} set={page} count={filtered.length} />
          </>
        )}
      </fieldset>
    </div>
  );
}

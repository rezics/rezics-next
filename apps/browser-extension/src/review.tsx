import { Menu } from '@rezics/ui/menu';
import { ActionBar } from '@rezics/ui/toolbar';
import { GoogleDocs } from './google';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import {
  ArrowLeft,
  ChevronDown,
  CornerUpLeft,
  Search,
  Download,
  GitBranch,
  HardDrive,
  Plus,
  Printer,
  Send,
  Trash2,
} from 'lucide-react';
import type { ConversationMessage } from '@rezics/document/conversation';
import { documentText } from '@rezics/document';
import { writeConversation, type ConversationImport, type ConversationFormat } from '@rezics/conversation-export';
import { Check, Pager, Warnings, toggle } from './controls';
import { formats, safeName } from './bundle';
import { useConversations } from './conversation-services';
import { Compare, Context, KnowledgeCopy, speaker } from './research';
import { plan, project, selection, scopes, type Plan } from './projection';

type Props = { initial: ConversationImport; back: () => void; save: (item: ConversationImport) => Promise<() => void> };

type PreviewStart = { panel?: 'studio' | 'context'; error?: string };

export interface ReviewStart {
  options?: Partial<Plan>;
  preview?: PreviewStart;
}

function MessageFacts({ message, hasMedia }: { message: ConversationMessage; hasMedia?: boolean }) {
  const facts = [
    message.generation?.sourceModelName,
    hasMedia && 'Original media',
    message.createdAt &&
      new Date(message.createdAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }),
  ].filter(Boolean);
  return facts.length ? <small>{facts.join(' · ')}</small> : null;
}

export function Review({
  initial,
  back,
  save,
  start,
  backLabel = 'Conversations',
}: Props & { start?: ReviewStart; backLabel?: string }) {
  const c = initial.conversation;
  const [options, set] = useState(() => ({ ...plan(initial), ...start?.options }));
  const [page, move] = useState(0);
  const [filter, find] = useState('');
  const [preview, show] = useState<({ initial: ConversationImport } & PreviewStart) | undefined>(
    () => start?.preview && { initial: project(initial, options), ...start.preview },
  );
  const [error, fail] = useState('');
  const { title, scope, anonymous, replacements, focus } = options;
  function change(next: Partial<Plan>) {
    set({ ...options, ...next });
    fail('');
  }
  const { messageIds, eligible } = selection(initial, options);
  const included = new Set(messageIds);
  const parents = new Set(c.messages.map((m) => m.parentId));
  const messages = useMemo(
    () => c.messages.map((m, i) => ({ m, i, text: documentText(m.body), who: speaker(c, m) })),
    [c],
  );
  const matches = messages.filter(
    ({ text, who }) => !filter || (who + ' ' + text).toLowerCase().includes(filter.toLowerCase()),
  );
  const leaves = c.messages.filter((m) => !parents.has(m.id));
  const ordinals = useMemo(() => new Map(messages.map(({ m, i }) => [m.id, i + 1])), [messages]);
  const current = initial.currentId && ordinals.get(initial.currentId);
  const media = new Set(initial.media?.map((file) => file.messageId));
  const currentPath = scope === 'branch' && focus === initial.currentId;
  const [pickMessage, pick] = useState(false);
  function setMessageScope(scope: 'single' | 'pair' | 'branch', focus: string) {
    pick(false);
    change({ scope, focus });
  }
  const hasBranches = leaves.length > 1;
  const shortcut = !!current && hasBranches;
  const choosingCurrent = shortcut && currentPath && !pickMessage;
  const [returning, setReturning] = useState(false);
  const transcript = useRef<HTMLDivElement>(null);
  const scroll = useRef(0);
  const filteredOut = included.size - matches.filter(({ m }) => included.has(m.id)).length;
  const [jumpTo, jump] = useState<{ id: string; focus: boolean }>();
  useLayoutEffect(() => {
    if (!preview && transcript.current) {
      window.scrollTo(0, 0);
      transcript.current.scrollTop = scroll.current;
    }
  }, [preview]);
  useLayoutEffect(() => {
    if (!jumpTo) return;
    const target = transcript.current?.querySelector<HTMLElement>('[data-jump]');
    if (jumpTo.focus) {
      target?.focus();
      target?.scrollIntoView({ block: 'nearest' });
    } else if (target && transcript.current)
      transcript.current.scrollTop +=
        target.getBoundingClientRect().top - transcript.current.getBoundingClientRect().top;
    jump(undefined);
  }, [jumpTo]);
  function locate(id: string, focus = true) {
    find('');
    move(Math.floor((ordinals.get(id)! - 1) / 25) * 25);
    jump({ id, focus });
  }
  if (preview)
    return (
      <Preview
        {...preview}
        sourceNumbers={messageIds.map((id, i) => (anonymous ? i + 1 : ordinals.get(id)!))}
        back={() => {
          setReturning(true);
          show(undefined);
        }}
        save={save}
      />
    );
  return (
    <div className="stack conversation-review">
      <ActionBar label={c.title} className="review-actions">
        <Button className="ui-control-sm" variant="ghost" size="sm" autoFocus={!returning} onClick={back}>
          <ArrowLeft />
          {backLabel}
        </Button>
        <Button
          autoFocus={returning}
          className="ui-control-sm"
          size="sm"
          aria-label={'Preview ' + included.size + (included.size === 1 ? ' message' : ' messages')}
          onClick={() => {
            try {
              scroll.current = transcript.current?.scrollTop ?? 0;
              show({ initial: project(initial, options) });
              window.scrollTo(0, 0);
            } catch (e) {
              fail(e instanceof Error ? e.message : 'Check your selection.');
            }
          }}
        >
          Preview ({included.size})
        </Button>
        {error && (
          <p role="alert" className="w-full">
            {error}
          </p>
        )}
      </ActionBar>
      <div>
        <h1 dir="auto">{c.title}</h1>
        <p>
          {c.source?.trim() || 'Source unavailable'} · {c.messages.length}{' '}
          {c.messages.length === 1 ? 'message' : 'messages'}
          {hasBranches && <> · {leaves.length} branch ends</>}
        </p>
      </div>
      <div className="review-layout">
        <div className="stack review-scope">
          <ChoiceField<Plan['scope'] | 'current'>
            label="Include"
            value={choosingCurrent ? 'current' : scope}
            items={[
              ...(shortcut ? [{ value: 'current' as const, label: 'Current branch through #' + current }] : []),
              ...(Object.keys(scopes) as Plan['scope'][]).map((value) => ({ value, label: scopes[value] })),
            ]}
            onValueChange={(next) => {
              pick(next === 'branch');
              if (next === 'current') change({ scope: 'branch', focus: initial.currentId! });
              else change(next === 'chosen' ? { scope: next, chosen: included } : { scope: next });
            }}
          />
          {!choosingCurrent && scope !== 'all' && scope !== 'chosen' && (
            <ChoiceField
              label="Message"
              value={focus}
              onValueChange={(id) => {
                change({ focus: id });
                locate(id, false);
              }}
              items={messages.map(({ m, i, who, text }) => ({
                value: m.id,
                label:
                  '#' +
                  (i + 1) +
                  ' ' +
                  who +
                  (m.id === initial.currentId ? ' (current)' : '') +
                  ' · ' +
                  text.slice(0, 45),
              }))}
            />
          )}
          {hasBranches && (
            <div className="review-branch">
              {current && initial.currentId ? (
                <Button className="ui-control-sm" variant="ghost" size="sm" onClick={() => locate(initial.currentId!)}>
                  <GitBranch aria-hidden />
                  Show current message #{current}
                </Button>
              ) : (
                <p>The source doesn’t identify a current branch.</p>
              )}
              {scope === 'all' && <small>All branches are selected before content settings apply.</small>}
            </div>
          )}
        </div>
        <section className="stack review-source">
          <div className="search">
            <Search size={16} aria-hidden />
            <Input
              type="search"
              placeholder="Find a message or speaker"
              aria-label="Filter this conversation"
              value={filter}
              onChange={(e) => {
                find(e.target.value);
                move(0);
                if (transcript.current) transcript.current.scrollTop = 0;
              }}
            />
          </div>
          <p role="status">
            {included.size} of {messages.length} included
            {filter && (
              <>
                {' '}
                · {matches.length} matching · {filteredOut} included outside this filter
              </>
            )}
          </p>
          <div className="transcript" ref={transcript}>
            {matches.slice(page, page + 25).map(({ m, i, who, text }) => (
              <article
                key={m.id}
                data-jump={jumpTo?.id === m.id || undefined}
                tabIndex={-1}
                data-included={included.has(m.id)}
              >
                <div className="row justify-between">
                  <Check
                    disabled={!eligible(m)}
                    checked={included.has(m.id)}
                    set={() => change({ scope: 'chosen', chosen: toggle(included, m.id) })}
                  >
                    <strong>
                      #{i + 1} · {who}
                      {!eligible(m) && ' · Excluded by content settings'}
                    </strong>
                  </Check>
                  <Menu
                    title={'Use message #' + (i + 1)}
                    trigger={
                      <Button
                        className="ui-touch-target"
                        size="sm"
                        variant="outline"
                        aria-label={'Use message #' + (i + 1)}
                      >
                        Use <ChevronDown />
                      </Button>
                    }
                    entries={[
                      {
                        type: 'item',
                        label: 'Only this',
                        disabled: !eligible(m),
                        onSelect: () => setMessageScope('single', m.id),
                      },
                      ...(m.parentId
                        ? [
                            {
                              type: 'item' as const,
                              label: 'With parent',
                              onSelect: () => setMessageScope('pair', m.id),
                            },
                          ]
                        : []),
                      { type: 'item', label: 'Branch to #' + (i + 1), onSelect: () => setMessageScope('branch', m.id) },
                    ]}
                  />
                </div>
                <div className="row">
                  {m.parentId && hasBranches && (
                    <Button
                      className="ui-touch-target"
                      size="xs"
                      variant="ghost"
                      aria-label={'Parent #' + ordinals.get(m.parentId)}
                      onClick={() => locate(m.parentId!)}
                    >
                      <CornerUpLeft aria-hidden /> #{ordinals.get(m.parentId)}
                    </Button>
                  )}
                  {m.id === initial.currentId && <span className="review-current">Current</span>}
                  <MessageFacts message={m} hasMedia={media.has(m.id)} />
                </div>
                <pre dir="auto">{text}</pre>
              </article>
            ))}
            {!matches.length && <p>No matching messages.</p>}
          </div>
          <Pager
            start={page}
            set={(next) => {
              move(next);
              if (transcript.current) transcript.current.scrollTop = 0;
            }}
            count={matches.length}
          />
        </section>
        <div className="stack review-copy">
          <Warnings items={initial.warnings} />
          {scope !== 'all' && (
            <p>Check the title and source details. They can describe messages outside this selection.</p>
          )}
          <label className="field">
            Export title
            <Input value={title} maxLength={512} onChange={(e) => change({ title: e.target.value })} />
          </label>
          <Check
            checked={anonymous}
            set={(anonymous) => change({ anonymous, title: anonymous ? 'Conversation' : c.title })}
          >
            Anonymize participants
          </Check>
          {anonymous && (
            <p>
              Removes names, source details, timestamps and link metadata. Inspect text, typed URLs, model labels and
              topics for identifying details.
            </p>
          )}
          <NativeDisclosure
            label="Content and redactions"
            open={!!replacements.length || !options.prompts || !options.answers}
          >
            <div className="stack">
              <Check checked={options.prompts} set={(prompts) => change({ prompts })}>
                Human and other non-AI messages
              </Check>
              <Check checked={options.answers} set={(answers) => change({ answers })}>
                AI answers
              </Check>
              <Check checked={options.models} set={(models) => change({ models })}>
                Model information
              </Check>
              <Check
                disabled={anonymous}
                checked={!anonymous && options.citations}
                set={(citations) => change({ citations })}
              >
                Reference lists
              </Check>
              <Check
                disabled={anonymous}
                checked={!anonymous && options.attachments}
                set={(attachments) => change({ attachments })}
              >
                Attachment links and available media
              </Check>
              <p>
                Replace exact text in the copy. Links and file contents are not rewritten. Original media is omitted
                when replacing text.
              </p>
              {replacements.map((rule, i) => (
                <div className="row" key={i}>
                  {(['find', 'replace'] as const).map((key) => (
                    <label className="field flex-1 min-w-24" key={key}>
                      {key === 'find' ? 'Find' : 'Replace with'}
                      <Input
                        maxLength={256}
                        aria-label={(key === 'find' ? 'Find ' : 'Replace with ') + (i + 1)}
                        value={rule[key]}
                        onChange={(e) =>
                          change({
                            replacements: replacements.map((r, n) => (n === i ? { ...r, [key]: e.target.value } : r)),
                          })
                        }
                      />
                    </label>
                  ))}
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="ui-touch-target self-end"
                    aria-label={'Remove rule ' + (i + 1)}
                    onClick={() => change({ replacements: replacements.filter((_, n) => n !== i) })}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
              <Button
                className="ui-control"
                variant="outline"
                disabled={replacements.length >= 32}
                onClick={() => change({ replacements: [...replacements, { find: '', replace: '' }] })}
              >
                <Plus />
                Add replacement
              </Button>
            </div>
          </NativeDisclosure>
        </div>
      </div>
    </div>
  );
}

function Preview({
  initial,
  back,
  save,
  panel,
  error: initialError,
  sourceNumbers,
}: Props & PreviewStart & { sourceNumbers: number[] }) {
  const { bundleFiles, download, print, sendToStudio, createDocument } = useConversations();
  const c = initial.conversation;
  const [format, choose] = useState<ConversationFormat>('md');
  const [status, say] = useState(''),
    [error, fail] = useState(initialError ?? '');
  const [pending, wait] = useState(false);
  const [compare, show] = useState(false);
  const [showSaved, locateSaved] = useState<() => void>();
  const json = useMemo(() => JSON.stringify(c, null, 2), [c]);
  const markdown = useMemo(() => new TextDecoder().decode(writeConversation(c, 'md')), [c]);
  const [offset, move] = useState(0);
  const studio = useRef<HTMLButtonElement>(null);
  const [confirm, ask] = useState(panel === 'studio');
  async function action(task: () => Promise<void>, message: string) {
    wait(true);
    say('');
    fail('');
    try {
      await task();
      say(message);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not complete this action.');
    } finally {
      wait(false);
    }
  }
  const ordinals = new Map(c.messages.map((m, i) => [m.id, sourceNumbers[i]]));
  const transcript = useRef<HTMLDivElement>(null);
  if (compare)
    return <Comparison items={[initial, initial]} sourceNumbers={sourceNumbers} save={save} back={() => show(false)} />;
  return (
    <div className="stack">
      <Button autoFocus={!confirm} className="ui-control self-start" variant="ghost" disabled={pending} onClick={back}>
        <ArrowLeft />
        Adjust selection
      </Button>
      <header>
        <h1 dir="auto">{c.title}</h1>
        <p>
          {c.excerpt ? 'Excerpt' : 'Entire conversation'}
          {c.edited && ' · Edited'} · {c.messages.length} {c.messages.length === 1 ? 'message' : 'messages'} ·{' '}
          {c.participants.length} {c.participants.length === 1 ? 'speaker' : 'speakers'}
        </p>
      </header>
      {/[\w.+-]+@[\w.-]+\.[\w-]+|https?:\/\/|(?:\d[ -]?){10}/i.test(json) && (
        <p className="notice">Check this copy for links, contact details or long numbers before sharing.</p>
      )}
      <div className="transcript" ref={transcript}>
        {c.messages.slice(offset, offset + 25).map((m) => (
          <article key={m.id}>
            <strong>
              #{ordinals.get(m.id)} · {speaker(c, m)}
              {m.parentId ? ' · Parent #' + ordinals.get(m.parentId) : ''}
            </strong>
            <MessageFacts message={m} />
            <pre dir="auto">{documentText(m.body)}</pre>
            {[...(m.references ?? []), ...(m.attachments ?? [])].map(({ title, url }, i) => (
              <p key={i}>
                {title} · {url}
              </p>
            ))}
          </article>
        ))}
      </div>
      <Pager
        start={offset}
        set={(next) => {
          move(next);
          if (transcript.current) transcript.current.scrollTop = 0;
        }}
        count={c.messages.length}
      />
      <NativeDisclosure label="Inspect all fields sent to Studio">
        <pre className="raw">{json}</pre>
      </NativeDisclosure>
      <div hidden={confirm} className="stack">
        <Context record={c} sourceNumbers={sourceNumbers} current={initial.currentId} open={panel === 'context'} />
        <fieldset className="stack min-w-0" disabled={pending}>
          <ChoiceField label="Export format" items={formats} value={format} onValueChange={choose} />
          <div className="row">
            <Button
              className="ui-control"
              onClick={() =>
                void action(
                  async () =>
                    download('REZICS-' + safeName(c.title) + '.' + format, new Blob([writeConversation(c, format)])),
                  'Download requested.',
                )
              }
            >
              <Download />
              Export
            </Button>
            <Button className="ui-control" variant="outline" onClick={() => print()}>
              <Printer />
              Print / PDF
            </Button>
            {c.messages.length > 1 && (
              <Button className="ui-control" variant="outline" onClick={() => show(true)}>
                Compare messages
              </Button>
            )}
          </div>
          {!!initial.media?.length && (
            <NativeDisclosure label={'Original media · ' + initial.media.length}>
              {initial.media.map((m, i) => (
                <p key={i}>
                  #{ordinals.get(m.messageId)} · {m.name} · {m.file.size} bytes
                </p>
              ))}
              <Button
                className="ui-control"
                variant="outline"
                onClick={() =>
                  void action(
                    async () =>
                      download(
                        'conversation.zip',
                        await bundleFiles(
                          { type: 'bundle', items: [initial], media: true, format },
                          new AbortController().signal,
                        ),
                      ),
                    'ZIP requested.',
                  )
                }
              >
                Include originals in ZIP
              </Button>
            </NativeDisclosure>
          )}
          {createDocument && <GoogleDocs record={c} create={createDocument} />}
          <KnowledgeCopy text={markdown} />
          <div className="row">
            {showSaved ? (
              <Button className="ui-control" variant="outline" onClick={showSaved}>
                <HardDrive />
                Show in Conversations
              </Button>
            ) : (
              <Button
                className="ui-control"
                variant="outline"
                onClick={() =>
                  void action(async () => {
                    const locate = await save(initial);
                    locateSaved(() => locate);
                  }, 'This copy is saved locally.')
                }
              >
                <HardDrive />
                Keep copy locally
              </Button>
            )}
            <Button
              className="ui-control"
              ref={studio}
              variant="outline"
              onClick={() => {
                say('');
                fail('');
                ask(true);
              }}
            >
              <Send />
              Open in Studio
            </Button>
          </div>
        </fieldset>
      </div>
      {confirm && (
        <fieldset className="box stack min-w-0" disabled={pending}>
          <h2>Send to Studio?</h2>
          <p>
            Sign in to <strong>{import.meta.env.REZICS_WEB_ORIGIN}</strong> first. Studio receives this copy without
            media files. Save or publish separately.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="row">
            <Button
              className="ui-control"
              variant="outline"
              autoFocus
              onClick={() => {
                fail('');
                ask(false);
                requestAnimationFrame(() => studio.current?.focus());
              }}
            >
              Cancel
            </Button>
            <Button
              className="ui-control"
              onClick={() =>
                void action(async () => {
                  await sendToStudio(c);
                  ask(false);
                }, 'Sent to the Studio import form. Check the draft before saving.')
              }
            >
              {' '}
              <Send />
              Send reviewed JSON
            </Button>
          </div>
        </fieldset>
      )}
      {pending && <p role="status">Working…</p>}
      {!confirm && error && <p role="alert">{error}</p>}
      <p role="status">{status}</p>
      <div className="print-copy">
        <pre>{markdown}</pre>
      </div>
    </div>
  );
}

export function Comparison({
  items,
  save,
  back,
  sourceNumbers,
}: {
  items: ConversationImport[];
  sourceNumbers?: number[];
  save: Props['save'];
  back: () => void;
}) {
  return (
    <Compare
      items={items}
      sourceNumbers={sourceNumbers}
      back={back}
      review={(item, close) => <Review initial={item} back={close} save={save} backLabel="Comparison" />}
    />
  );
}

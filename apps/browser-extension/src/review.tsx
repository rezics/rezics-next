import { GoogleDocs } from './google';
import { useMemo, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ArrowLeft, Download, GitBranch, HardDrive, Plus, Printer, Send, Trash2 } from 'lucide-react';
import { documentText } from '@rezics/document';
import { writeConversation, type ConversationImport, type ConversationFormat } from '@rezics/conversation-export';
import { Check, Choice, Pager, Warnings, toggle } from './controls';
import { formats, safeName } from './bundle';
import { useConversations } from './conversation-services';
import { Compare, Context, KnowledgeCopy, speaker } from './research';
import { plan, project, selection, scopes, type Plan } from './projection';

type Props = { initial: ConversationImport; back: () => void; save: (item: ConversationImport) => Promise<void> };

type PreviewStart = { panel?: 'studio' | 'context'; error?: string };

export interface ReviewStart {
  options?: Partial<Plan>;
  preview?: PreviewStart;
}

export function Review({ initial, back, save, start }: Props & { start?: ReviewStart }) {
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
  if (preview) return <Preview {...preview} back={() => show(undefined)} save={save} />;
  return (
    <div className="stack">
      <Button variant="ghost" className="self-start" autoFocus onClick={back}>
        <ArrowLeft />
        Conversations
      </Button>
      <h1 dir="auto">{c.title}</h1>
      <p>
        {c.source?.trim() || 'Source unavailable'} · {c.messages.length}{' '}
        {c.messages.length === 1 ? 'message' : 'messages'}
        {leaves.length > 1 && <> · {leaves.length} branch ends</>}
      </p>
      <Warnings items={initial.warnings} />
      <Choice label="Include" options={scopes} value={scope} set={(scope) => change({ scope })} />
      {scope !== 'all' && scope !== 'chosen' && (
        <Choice
          label="Message"
          value={focus}
          set={(focus) => change({ focus })}
          options={Object.fromEntries(
            messages.map(({ m, i, who, text }) => [
              m.id,
              '#' + (i + 1) + ' ' + who + (m.id === initial.currentId ? ' (current)' : '') + ' · ' + text.slice(0, 45),
            ]),
          )}
        />
      )}
      <section className="stack">
        <Input
          type="search"
          placeholder="Filter this conversation"
          aria-label="Filter this conversation"
          value={filter}
          onChange={(e) => {
            find(e.target.value);
            move(0);
          }}
        />
        <p role="status">
          {included.size} of {messages.length} included
          {filter && <> · {matches.length} matching. Filters only change the list.</>}
        </p>
        <div className="transcript">
          {matches.slice(page, page + 25).map(({ m, i, who, text }) => (
            <article key={m.id}>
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
              <small>
                {m.generation?.sourceModelName} {m.createdAt}
              </small>
              <pre dir="auto">{text}</pre>
              <div className="row">
                <Button size="xs" variant="outline" onClick={() => change({ scope: 'single', focus: m.id })}>
                  Only this
                </Button>
                {m.parentId && (
                  <Button size="xs" variant="outline" onClick={() => change({ scope: 'pair', focus: m.id })}>
                    With parent
                  </Button>
                )}
                <Button size="xs" variant="ghost" onClick={() => change({ scope: 'branch', focus: m.id })}>
                  <GitBranch />
                  Branch to #{i + 1}
                </Button>
              </div>
            </article>
          ))}
          {!matches.length && <p>No matching messages.</p>}
        </div>
        <Pager start={page} set={move} count={matches.length} />
      </section>
      {scope !== 'all' && <p>Check the title and source details. They can describe messages outside this selection.</p>}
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
          Removes names, source details, timestamps and link metadata. Inspect text, typed URLs, model labels and topics
          for identifying details.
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
            Replace exact text in the copy. Links and file contents are not rewritten. Original media is omitted when
            replacing text.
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
                className="self-end"
                aria-label={'Remove rule ' + (i + 1)}
                onClick={() => change({ replacements: replacements.filter((_, n) => n !== i) })}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            variant="outline"
            disabled={replacements.length >= 32}
            onClick={() => change({ replacements: [...replacements, { find: '', replace: '' }] })}
          >
            <Plus />
            Add replacement
          </Button>
        </div>
      </NativeDisclosure>
      {error && <p role="alert">{error}</p>}
      <Button
        onClick={() => {
          try {
            show({ initial: project(initial, options) });
            window.scrollTo(0, 0);
          } catch (e) {
            fail(e instanceof Error ? e.message : 'Check your selection.');
          }
        }}
      >
        Preview {included.size} {included.size === 1 ? 'message' : 'messages'}
      </Button>
    </div>
  );
}

function Preview({ initial, back, save, panel, error: initialError }: Props & PreviewStart) {
  const { bundleFiles, download, print, sendToStudio, createDocument } = useConversations();
  const c = initial.conversation;
  const [format, choose] = useState<ConversationFormat>('md');
  const [status, say] = useState(''),
    [error, fail] = useState(initialError ?? '');
  const [pending, wait] = useState(false);
  const [compare, show] = useState(false);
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
  const [copy, review] = useState<ConversationImport>();
  if (copy) return <Review initial={copy} save={save} back={() => review(undefined)} />;
  if (compare) return <Compare review={review} items={[initial, initial]} back={() => show(false)} />;
  return (
    <div className="stack">
      <Button autoFocus={!confirm} className="self-start" variant="ghost" disabled={pending} onClick={back}>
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
      <div className="transcript">
        {c.messages.slice(offset, offset + 25).map((m) => (
          <article key={m.id}>
            <strong>
              {speaker(c, m)} · {m.id}
            </strong>
            <small>
              {m.parentId ? 'From ' + m.parentId + ' · ' : ''}
              {m.generation?.sourceModelName} {m.createdAt}
            </small>
            <pre dir="auto">{documentText(m.body)}</pre>
            {[...(m.references ?? []), ...(m.attachments ?? [])].map(({ title, url }, i) => (
              <p key={i}>
                {title} · {url}
              </p>
            ))}
          </article>
        ))}
      </div>
      <Pager start={offset} set={move} count={c.messages.length} />
      <NativeDisclosure label="Inspect all fields sent to Studio">
        <pre className="raw">{json}</pre>
      </NativeDisclosure>
      <div hidden={confirm} className="stack">
        <Context record={c} current={initial.currentId} open={panel === 'context'} />
        <fieldset className="stack min-w-0" disabled={pending}>
          <Choice label="Export format" options={formats} value={format} set={choose} />
          <div className="row">
            <Button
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
            <Button variant="outline" onClick={() => print()}>
              <Printer />
              Print / PDF
            </Button>
            {c.messages.length > 1 && (
              <Button variant="outline" onClick={() => show(true)}>
                Compare answers
              </Button>
            )}
          </div>
          {!!initial.media?.length && (
            <NativeDisclosure label={'Original media · ' + initial.media.length}>
              {initial.media.map((m, i) => (
                <p key={i}>
                  {m.messageId} · {m.name} · {m.file.size} bytes
                </p>
              ))}
              <Button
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
            <Button variant="outline" onClick={() => void action(() => save(initial), 'This copy is saved locally.')}>
              <HardDrive />
              Keep copy locally
            </Button>
            <Button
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

import { useState } from 'react';
import { documentText } from '@rezics/document';
import type { Conversation, ConversationMessage } from '@rezics/document/conversation';
import { conversationContext } from '@rezics/document/conversation-context';
import { markdownText, type ConversationImport } from '@rezics/conversation-export';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ArrowLeft, Copy, Download } from 'lucide-react';
import { Check, Choice } from './controls';
import { comparison } from './compare';
import { useConversations } from './conversation-services';

export function speaker(record: Conversation, message: ConversationMessage) {
  return record.participants.find((p) => p.id === message.participantId)!.displayName;
}
function turnLabels(record: Conversation) {
  return Object.fromEntries(
    record.messages.map((m, i) => [
      m.id,
      '#' + (i + 1) + ' · ' + speaker(record, m) + ' · ' + documentText(m.body).slice(0, 46),
    ]),
  );
}
export function CopyText({ text, label }: { text: string; label: string }) {
  const { copy } = useConversations();
  const [status, say] = useState('');
  return (
    <div className="row">
      <Button
        variant="outline"
        onClick={async () => {
          try {
            await copy(text);
            say('Copied.');
          } catch {
            say('Copy denied. Select the text manually.');
          }
        }}
      >
        <Copy />
        {label}
      </Button>
      <span role="status">{status}</span>
    </div>
  );
}
export function KnowledgeCopy({ text }: { text: string }) {
  return (
    <div className="row">
      <CopyText text={text} label="Copy Markdown for Knowledge" />
      <a href={import.meta.env.REZICS_WEB_ORIGIN + '/en/knowledge/new'} target="_blank" rel="noreferrer">
        Open a new note ↗
      </a>
    </div>
  );
}

export function Context({
  record,
  current,
  open,
}: {
  record: Conversation;
  current?: string;
  open?: boolean;
}) {
  const [turn, select] = useState(current ?? record.messages.at(-1)!.id);
  const [budget, setBudget] = useState(16000);
  const [agents, include] = useState(false);
  const [references, cite] = useState(false);
  const id = record.messages.some((m) => m.id === turn) ? turn : record.messages.at(-1)!.id;
  const byId = new Map(record.messages.map((m) => [m.id, m]));
  const kind = new Map(record.participants.map((p) => [p.id, p.kind]));
  const extra: string[] = [];
  let parent = byId.get(id)?.parentId;
  while (parent && agents && extra.length < 99) {
    const row = byId.get(parent)!;
    if (kind.get(row.participantId) === 'agent') extra.push(parent);
    parent = row.parentId;
  }
  const result = conversationContext(record, {
    messageId: id,
    maxCharacters: Math.max(1, Math.min(64000, Math.trunc(budget))),
    include: extra,
    limit: 100,
  });
  const text = result.messages
    .map((m) => {
      const sources = references ? (byId.get(m.id)?.references ?? []) : [];
      return [
        '## ' + markdownText(m.displayName),
        m.text,
        ...sources.map((r) => 'Source · ' + markdownText(r.title) + ' · ' + r.url),
      ].join('\n\n');
    })
    .join('\n\n');
  return (
    <NativeDisclosure label="Continue in another AI" open={open}>
      <div className="stack">
        <Choice label="Continue from" value={id} set={select} options={turnLabels(record)} />
        <label className="field">
          Message text budget (1–64,000 characters)
          <Input type="number" min="1" max="64000" value={budget} onChange={(e) => setBudget(Number(e.target.value))} />
        </label>
        <Check checked={agents} set={include}>
          Include earlier AI answers on this branch
        </Check>
        {record.messages.some((m) => m.references?.length) && (
          <Check checked={references} set={cite}>
            Append source lists outside the text budget
          </Check>
        )}
        <p>
          Includes the starting message and nearby human context. Inspect pasted instructions before using them with
          another model.
        </p>
        {(result.truncated || extra.length === 99) && (
          <p className="notice">Context limited by budget or message count.</p>
        )}
        <Textarea value={text} readOnly rows={8} aria-label="Context Markdown" />
        <CopyText text={text} label="Copy context" />
      </div>
    </NativeDisclosure>
  );
}

export function Compare({
  items,
  back,
  review,
}: {
  items: ConversationImport[];
  back: () => void;
  review: (item: ConversationImport) => void;
}) {
  const { download } = useConversations();
  const [problem, fail] = useState('');
  const [ids, set] = useState(() =>
    items.map(({ conversation: c }, i) => {
      const agents = new Set(c.participants.filter((p) => p.kind === 'agent').map((p) => p.id));
      const answers = c.messages.filter((m) => agents.has(m.participantId));
      const offset = items[0] === items[1] ? -1 - i : -1;
      return answers.at(offset)?.id ?? c.messages.at(offset)?.id ?? c.messages.at(-1)!.id;
    }),
  );
  const [notes, edit] = useState('');
  const [turns] = useState(() => items.map(({ conversation }) => turnLabels(conversation)));
  const blocks = items.map(({ conversation: c }, i) => {
    const m = c.messages.find((x) => x.id === ids[i])!;
    const p = c.messages.find((x) => x.id === m.parentId);
    return {
      m,
      p,
      title:
        c.title +
        ' · #' +
        (c.messages.indexOf(m) + 1) +
        ' · ' +
        speaker(c, m) +
        (m.generation?.sourceModelName ? ' · ' + m.generation.sourceModelName : ''),
    };
  });
  const text =
    blocks
      .map(
        ({ m, p, title }) =>
          '## ' +
          markdownText(title) +
          '\n\n' +
          (p ? 'Parent\n\n' + markdownText(documentText(p.body)) + '\n\n' : '') +
          markdownText(documentText(m.body)),
      )
      .join('\n\n') +
    '\n\n## Review\n\n' +
    markdownText(notes);
  return (
    <section className="stack">
      <Button className="self-start" variant="ghost" onClick={back}>
        <ArrowLeft />
        Back
      </Button>
      <h1>Compare messages</h1>
      <p>
        Check the parent prompts before comparing answers. These are local source labels, not verified model identities.
      </p>
      <div className="pair">
        {blocks.map(({ m, p, title }, i) => (
          <div key={i} className="stack box">
            <Choice
              options={turns[i]!}
              label={'Message ' + (i + 1)}
              value={ids[i]!}
              set={(id) => set(ids.map((v, n) => (i === n ? id : v)))}
            />
            <h3>{title}</h3>
            {p && (
              <NativeDisclosure label="Parent">
                <pre>{documentText(p.body)}</pre>
              </NativeDisclosure>
            )}
            <pre>{documentText(m.body)}</pre>
          </div>
        ))}
      </div>
      <label className="field">
        Review
        <Textarea rows={4} value={notes} onChange={(e) => edit(e.target.value)} />
      </label>
      <Button
        onClick={() => {
          try {
            const conversation = comparison(
              blocks.map(({ m }, i) => ({ record: items[i]!.conversation, message: m })),
              notes,
            );
            review({
              conversation,
              warnings: [
                'Edited comparison. Each selected message keeps its own parent if available. Other context and original files are excluded.',
              ],
            });
          } catch {
            fail('These excerpts exceed a native conversation limit. Choose shorter messages or download Markdown.');
          }
        }}
      >
        Review as a new conversation
      </Button>
      {problem && <p role="alert">{problem}</p>}
      <Button variant="outline" onClick={() => download('comparison.md', new Blob([text], { type: 'text/markdown' }))}>
        <Download />
        Download comparison
      </Button>
      <KnowledgeCopy text={text} />
    </section>
  );
}

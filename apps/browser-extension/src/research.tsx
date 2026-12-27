import { useState, type ReactNode } from 'react';
import { documentText } from '@rezics/document';
import type { Conversation, ConversationMessage } from '@rezics/document/conversation';
import { conversationContext } from '@rezics/document/conversation-context';
import { markdownText, type ConversationImport } from '@rezics/conversation-export';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ArrowLeft, Copy, Download } from 'lucide-react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Check } from './controls';
import { comparison } from './compare';
import { useConversations } from './conversation-services';

export function speaker(record: Conversation, message: ConversationMessage) {
  return record.participants.find((p) => p.id === message.participantId)!.displayName;
}
function turnChoices(record: Conversation, sourceNumbers?: number[]) {
  return record.messages.map((m, i) => ({
    value: m.id,
    label: '#' + (sourceNumbers?.[i] ?? i + 1) + ' · ' + speaker(record, m) + ' · ' + documentText(m.body).slice(0, 46),
  }));
}
export function CopyText({ text, label }: { text: string; label: string }) {
  const { copy } = useConversations();
  const [status, say] = useState('');
  return (
    <div className="row">
      <Button
        className="ui-control"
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
  sourceNumbers,
  open,
}: {
  record: Conversation;
  current?: string;
  sourceNumbers?: number[];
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
        <ChoiceField
          label="Continue from"
          value={id}
          onValueChange={select}
          items={turnChoices(record, sourceNumbers)}
        />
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
  sourceNumbers,
}: {
  items: ConversationImport[];
  sourceNumbers?: number[];
  back: () => void;
  review: (item: ConversationImport, back: () => void) => ReactNode;
}) {
  const { download } = useConversations();
  const [problem, fail] = useState('');
  const [ids, set] = useState(() =>
    items.map(({ conversation: c, currentId }, i) => {
      const agents = new Set(c.participants.filter((p) => p.kind === 'agent').map((p) => p.id));
      const answers = c.messages.filter((m) => agents.has(m.participantId));
      const first = answers.find((m) => m.id === currentId) ?? answers.at(-1) ?? c.messages.at(-1)!;
      if (i === 0 || items[0] !== items[1]) return first.id;
      const other = (message: ConversationMessage) => message.id !== first.id;
      const sibling = first.parentId && answers.findLast((m) => other(m) && m.parentId === first.parentId);
      return (sibling || answers.findLast(other) || c.messages.findLast(other) || first).id;
    }),
  );
  const [notes, edit] = useState('');
  const [copy, showCopy] = useState<ConversationImport>();
  const [returning, setReturning] = useState(false);
  const [turns] = useState(() => items.map(({ conversation }) => turnChoices(conversation, sourceNumbers)));
  if (copy)
    return review(copy, () => {
      setReturning(true);
      showCopy(undefined);
    });
  const blocks = items.map(({ conversation: c }, i) => {
    const m = c.messages.find((x) => x.id === ids[i])!;
    const p = c.messages.find((x) => x.id === m.parentId);
    return {
      m,
      p,
      title:
        c.title +
        ' · #' +
        (sourceNumbers?.[c.messages.indexOf(m)] ?? c.messages.indexOf(m) + 1) +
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
      <Button autoFocus={!returning} className="ui-control self-start" variant="ghost" onClick={back}>
        <ArrowLeft />
        Back
      </Button>
      <h1>Compare messages</h1>
      <p>Compare each message with its own prompt. Model labels come from the source and may be unverified.</p>
      <div className="pair">
        {blocks.map(({ m, p, title }, i) => (
          <div key={i} className="stack box">
            <ChoiceField
              items={turns[i]!}
              label={'Message ' + (i + 1)}
              value={ids[i]!}
              onValueChange={(id) => set(ids.map((v, n) => (i === n ? id : v)))}
            />
            <h3>{title}</h3>
            {p && (
              <NativeDisclosure label="Parent message" open>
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
        className="ui-control"
        autoFocus={returning}
        onClick={() => {
          try {
            const conversation = comparison(
              blocks.map(({ m }, i) => ({ record: items[i]!.conversation, message: m })),
              notes,
            );
            showCopy({
              conversation,
              warnings: [
                'Each message keeps its own parent when available. Other context and original files are excluded.',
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
      <Button
        className="ui-control"
        variant="outline"
        onClick={() => download('comparison.md', new Blob([text], { type: 'text/markdown' }))}
      >
        <Download />
        Download comparison
      </Button>
      <KnowledgeCopy text={text} />
    </section>
  );
}

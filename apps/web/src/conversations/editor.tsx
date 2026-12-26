import { fromPlainText, hasDocumentContent } from '@rezics/document';
import {
  parseConversation,
  type Conversation,
  type ConversationMessage,
  type ConversationGeneration,
  type ConversationParticipant,
} from '@rezics/document/conversation';
import { importConversation } from '@rezics/document/conversation-import';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { FileUp, Pencil, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PreferredRichTextEditor } from '../editor/preferred-rich-text-editor';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { field, row } from './common';
import { CheckField, SelectField, Subjects, TextField } from './fields';
import { ExportConversation, Transcript } from './transcript';

export function ImportForm({ start }: { start: (conversation: Conversation, warning: boolean) => void }) {
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const { release } = useAuthoringDeparture(!!text, loading, text);
  function parse(raw: string) {
    try {
      const result = importConversation(raw);
      release();
      start(result.conversation, !!result.warnings.length);
    } catch {
      setError(true);
    }
  }
  type Candidate = { conversation: Conversation; warning: boolean };
  const [items, setItems] = useState<Candidate[]>([]);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState('');
  const [warning, setWarning] = useState(false);
  const [mounted, setMounted] = useState(false);
  const reader = useRef<Worker | null>(null);
  useEffect(() => {
    setMounted(true);
    return () => reader.current?.terminate();
  }, []);
  function load(files: File[]) {
    setLoading(true);
    setError(false);
    setItems([]);
    setSelected('');
    setFilter('');
    setWarning(false);
    function finish() {
      reader.current?.terminate();
      reader.current = null;
      setLoading(false);
    }
    function failed() {
      finish();
      setError(true);
    }
    try {
      const worker = new Worker(new URL('./archive.worker.ts', import.meta.url), { type: 'module' });
      reader.current = worker;
      worker.onerror = failed;
      worker.onmessage = ({ data }: MessageEvent<{ items: Candidate[]; warning: boolean }>) => {
        finish();
        const [first] = data.items;
        if (!first) return setError(true);
        if (data.items.length === 1) {
          release();
          return start(first.conversation, data.warning || first.warning);
        }
        setWarning(data.warning);
        setItems(data.items);
      };
      worker.postMessage(files);
    } catch {
      failed();
    }
  }
  const matches = items.flatMap(({ conversation }, i): [string, string][] =>
    conversation.title.toLowerCase().includes(filter.trim().toLowerCase())
      ? [[String(i), '#' + (i + 1) + ' · ' + conversation.title]]
      : [],
  );
  return (
    <FormSection title={m.conversation_create()} description={m.conversation_import_help()}>
      <label className={field}>
        {m.conversation_file()}
        <Input
          type="file"
          disabled={loading || !!text}
          multiple
          data-rezics-import={mounted && !text && !items.length ? 'ready' : undefined}
          accept=".zip,.html,.htm,.json,.jsonl,.md,.txt"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (files.length) load(files);
          }}
        />
      </label>
      {loading && <p role="status">{m.conversation_import()}…</p>}
      {items.length > 0 && (
        <FormFields>
          {warning && <p role="status">{m.conversation_warning()}</p>}
          <TextField
            label={m.conversation_find()}
            value={filter}
            change={(value) => {
              setFilter(value);
              setSelected('');
            }}
          />
          <SelectField
            label={m.conversation_title() + ' (' + matches.length + ')'}
            value={selected}
            change={setSelected}
            options={[['', '—'], ...matches]}
          />
          <FormActions>
            <Button
              type="button"
              disabled={!selected}
              onClick={() => {
                const entry = items[Number(selected)]!;
                release();
                start(entry.conversation, entry.warning || warning);
              }}
            >
              {m.conversation_import()}
            </Button>
            <Button variant="outline" type="button" onClick={() => setItems([])}>
              {m.action_cancel()}
            </Button>
          </FormActions>
        </FormFields>
      )}
      <label className={field}>
        {m.conversation_paste()}
        <Textarea
          rows={7}
          className="min-h-36 font-mono text-sm"
          disabled={loading || !!items.length}
          value={text}
          onChange={(e) => {
            setText(e.currentTarget.value);
            setError(false);
          }}
          placeholder={'# ' + m.thread_title_label() + '\n\n## User\n…\n\n## Assistant\n…'}
        />
      </label>
      {error && <p role="alert">{m.conversation_import_invalid()}</p>}
      <FormActions>
        <Button type="button" disabled={!text.trim() || loading} onClick={() => parse(text)}>
          <FileUp />
          {m.conversation_import()}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={loading || !!text || !!items.length}
          onClick={() =>
            start(
              {
                version: 'rezics-conversation-v1',
                title: '',
                participants: [],
                messages: [],
              },
              false,
            )
          }
        >
          <Plus />
          {m.conversation_manual()}
        </Button>
      </FormActions>
    </FormSection>
  );
}

function Participant({
  speaker,
  change,
}: {
  speaker: ConversationParticipant;
  change: (p: ConversationParticipant) => void;
}) {
  return (
    <FormFields>
      <TextField
        label={m.conversation_name()}
        value={speaker.displayName}
        change={(displayName) => change({ ...speaker, displayName })}
      />
      <Subjects
        label={m.conversation_identity()}
        ids={speaker.subjectId ? [speaker.subjectId] : []}
        change={(ids) => {
          const { subjectId, ...other } = speaker;
          change(ids[0] ? { ...other, subjectId: ids[0] } : other);
        }}
      />
    </FormFields>
  );
}

type ModelField = 'modelSubjectId' | 'modelReleaseSubjectId' | 'applicationSubjectId';
function ModelFields({
  generation,
  change,
}: {
  generation: ConversationGeneration | undefined;
  change: (next: ConversationGeneration) => void;
}) {
  const fields: [ModelField, string, string][] = [
    ['modelSubjectId', m.conversation_model(), 'rezics:AIModel'],
    ['modelReleaseSubjectId', m.conversation_release(), 'rezics:AIModelRelease'],
    ['applicationSubjectId', m.conversation_app(), 'schema:SoftwareApplication'],
  ];
  return (
    <FormSection title={m.conversation_generation()} description={generation?.sourceModelName}>
      {fields.map(([key, label, type]) => (
        <Subjects
          key={key}
          type={type}
          label={label}
          ids={generation?.[key] ? [generation[key]] : []}
          change={(ids) => {
            const next: ConversationGeneration = { ...generation, provenance: 'declared' };
            if (ids[0]) next[key] = ids[0];
            else delete next[key];
            change(next);
          }}
        />
      ))}
    </FormSection>
  );
}

function EditTurn({
  conversation,
  index,
  done,
  cancel,
}: {
  conversation: Conversation;
  index: number;
  done: (next: Conversation) => void;
  cancel: () => void;
}) {
  const { participants, messages } = conversation;
  const current = messages[index];
  const [message, update] = useState<ConversationMessage>(
    () =>
      current ?? {
        id: crypto.randomUUID(),
        participantId: participants[0]?.id ?? '',
        body: fromPlainText('', 'blocks'),
        ...(messages[index - 1] ? { parentId: messages[index - 1]!.id } : {}),
      },
  );
  const [newSpeaker, change] = useState<ConversationParticipant>(() => ({
    id: crypto.randomUUID(),
    kind: 'human',
    displayName: '',
  }));
  const [pending, setPending] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    anchor.current?.scrollIntoView({ block: 'start' });
  }, []);
  const speaker = participants.find((p) => p.id === message.participantId) ?? newSpeaker;
  const options = messages
    .slice(0, index)
    .map((p, i): [string, string] => [
      p.id,
      '#' + (i + 1) + ' · ' + (participants.find((s) => s.id === p.participantId)?.displayName ?? ''),
    ]);
  function relation(key: 'parentId' | 'replyTo', id: string) {
    const next = { ...message };
    if (id) next[key] = id;
    else delete next[key];
    update(next);
  }
  function apply() {
    const turns = messages.slice();
    turns[index] = { ...message, participantId: speaker.id };
    try {
      done(
        parseConversation({
          ...conversation,
          title: conversation.title.trim() || m.conversation_title(),
          messages: turns,
          participants: speaker === newSpeaker ? [...participants, newSpeaker] : participants,
        }),
      );
    } catch {
      setInvalid(true);
    }
  }
  return (
    <div ref={anchor} className="scroll-mt-24">
      <FormSection title={'#' + (index + 1)}>
        <SelectField
          label={m.conversation_participant()}
          value={message.participantId}
          change={(participantId) => {
            const { generation, ...rest } = message;
            update({
              ...rest,
              participantId,
              ...(rest.addressedTo ? { addressedTo: rest.addressedTo.filter((id) => id !== participantId) } : {}),
            });
          }}
          options={[
            ...participants.map((p) => [p.id, p.displayName] as [string, string]),
            ['', m.conversation_new_participant()],
          ]}
        />
        {!message.participantId && (
          <>
            <SelectField
              label={m.conversation_speaker_type()}
              value={newSpeaker.kind}
              change={(kind) => {
                change({ ...newSpeaker, kind: kind === 'agent' ? 'agent' : 'human' });
                const { generation, ...other } = message;
                update(other);
              }}
              options={[
                ['human', m.conversation_human()],
                ['agent', m.conversation_agent()],
              ]}
            />
            <Participant speaker={newSpeaker} change={change} />
          </>
        )}
        {index > 0 && (
          <FormFields>
            <SelectField
              label={m.conversation_parent()}
              value={message.parentId ?? ''}
              change={(id) => relation('parentId', id)}
              options={[['', '—'], ...options]}
            />
            <SelectField
              label={m.conversation_reply()}
              value={message.replyTo ?? ''}
              change={(id) => relation('replyTo', id)}
              options={[['', '—'], ...options]}
            />
          </FormFields>
        )}
        {participants.length > 1 && (
          <NativeDisclosure label="@">
            {participants
              .filter((p) => p.id !== message.participantId)
              .map((p) => {
                const addressed = message.addressedTo ?? [];
                const active = addressed.includes(p.id);
                return (
                  <CheckField
                    key={p.id}
                    label={'@' + p.displayName}
                    value={active}
                    disabled={!active && addressed.length >= 32}
                    change={(include) =>
                      update({
                        ...message,
                        addressedTo: include ? [...addressed, p.id] : addressed.filter((id) => id !== p.id),
                      })
                    }
                  />
                );
              })}
          </NativeDisclosure>
        )}
        <PreferredRichTextEditor
          lang={getLocale()}
          compact
          label={m.conversation_message()}
          value={message.body}
          onSnapshotPending={() => setPending(true)}
          onSnapshotError={() => {
            setInvalid(true);
            setPending(true);
          }}
          onChange={(body) => {
            update((current) => ({ ...current, body }));
            setPending(false);
            setInvalid(false);
          }}
        />
        {speaker.kind === 'agent' && (
          <ModelFields generation={message.generation} change={(generation) => update({ ...message, generation })} />
        )}
        <Subjects
          label={m.conversation_about()}
          multiple
          ids={message.subjectIds ?? []}
          change={(subjectIds) => update({ ...message, subjectIds })}
        />
        {invalid && <p role="alert">{m.conversation_invalid()}</p>}
        <FormActions>
          <Button
            type="button"
            disabled={pending || !speaker.displayName.trim() || !hasDocumentContent(message.body)}
            onClick={apply}
          >
            {m.conversation_apply()}
          </Button>
          <Button type="button" variant="outline" onClick={cancel}>
            {m.action_cancel()}
          </Button>
        </FormActions>
      </FormSection>
    </div>
  );
}

export function DraftEditor({
  conversation,
  change,
  turn,
  setTurn,
  disabled,
}: {
  conversation: Conversation;
  change: (next: Conversation) => void;
  turn: number | null;
  setTurn: (index: number | null) => void;
  disabled: boolean;
}) {
  const [speakerId, chooseSpeaker] = useState('');
  const speaker = conversation.participants.find((p) => p.id === speakerId) ?? conversation.participants[0];
  if (turn !== null)
    return (
      <EditTurn
        conversation={conversation}
        index={turn}
        done={(next) => {
          change(next);
          setTurn(null);
        }}
        cancel={() => setTurn(null)}
      />
    );
  return (
    <>
      <TextField
        label={m.thread_title_label()}
        value={conversation.title}
        change={(title) => change({ ...conversation, title })}
      />
      <Subjects
        label={m.conversation_about()}
        ids={conversation.subjectIds ?? []}
        multiple
        change={(subjectIds) => change({ ...conversation, subjectIds })}
      />
      {speaker && (
        <NativeDisclosure label={m.conversation_participants()}>
          <div className="grid gap-5">
            <SelectField
              label={m.conversation_participant()}
              value={speaker.id}
              change={chooseSpeaker}
              disabled={disabled}
              options={conversation.participants.map((p) => [p.id, p.displayName])}
            />
            <Participant
              key={speaker.id}
              speaker={speaker}
              change={(next) =>
                change({
                  ...conversation,
                  participants: conversation.participants.map((item) => (item.id === next.id ? next : item)),
                })
              }
            />
          </div>
        </NativeDisclosure>
      )}
      <div className={row}>
        <Button
          type="button"
          variant="outline"
          disabled={disabled || conversation.messages.length === 2000}
          onClick={() => setTurn(conversation.messages.length)}
        >
          <Plus />
          {m.conversation_add()}
        </Button>
        {!!conversation.messages.length && <ExportConversation conversation={conversation} />}
      </div>
      {!!conversation.messages.length && (
        <Transcript
          conversation={conversation}
          heading={false}
          actions={(_, index) => (
            <Button
              className="justify-self-start"
              type="button"
              disabled={disabled}
              variant="outline"
              onClick={() => setTurn(index)}
            >
              <Pencil />
              {m.conversation_edit_message()}
            </Button>
          )}
        />
      )}
    </>
  );
}

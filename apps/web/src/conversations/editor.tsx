import { fromPlainText, hasDocumentContent } from '@rezics/document';
import {
  parseConversation,
  type Conversation,
  type ConversationMessage,
  type ConversationGeneration,
  type ConversationParticipant,
} from '@rezics/document/conversation';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { ArrowLeft, GitBranch, Pencil, Plus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PreferredRichTextEditor } from '../editor/preferred-rich-text-editor';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { draftDepartureMessages, help, row } from './common';
import { CheckField, SelectField, Subjects, TextField } from './fields';
import type { ArchiveFocus } from './archive-occurrence';
import { Transcript } from './transcript';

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
      <NativeDisclosure label={m.conversation_identity()}>
        <Subjects
          label={m.conversation_identity()}
          ids={speaker.subjectId ? [speaker.subjectId] : []}
          change={(ids) => {
            const { subjectId, ...other } = speaker;
            change(ids[0] ? { ...other, subjectId: ids[0] } : other);
          }}
        />
      </NativeDisclosure>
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
  parent,
  done,
  cancel,
}: {
  conversation: Conversation;
  index: number;
  parent: string | undefined;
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
        ...(parent ? { parentId: parent } : {}),
      },
  );
  const [newSpeaker, change] = useState<ConversationParticipant>(() => ({
    id: crypto.randomUUID(),
    kind: 'human',
    displayName: '',
  }));
  const [pending, setPending] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const initial = useRef(message);
  const edited =
    message !== initial.current || !!newSpeaker.displayName || !!newSpeaker.subjectId || newSpeaker.kind !== 'human';
  const departure = useAuthoringDeparture(
    edited || pending,
    false,
    message.id,
    cancel,
    undefined,
    undefined,
    draftDepartureMessages(),
  );
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    anchor.current?.scrollIntoView({ block: 'start' });
  }, []);
  const speaker = participants.find((p) => p.id === message.participantId) ?? newSpeaker;
  const names = new Map(participants.map((p) => [p.id, p.displayName]));
  const options = messages
    .slice(0, index)
    .map((p, i): [string, string] => [p.id, '#' + (i + 1) + ' · ' + (names.get(p.participantId) ?? '')]);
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
      <FormSection title={m.conversation_message() + ' #' + (index + 1)}>
        {participants.length > 0 && (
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
              ...(participants.length < 128 ? [['', m.conversation_new_participant()] as [string, string]] : []),
            ]}
          />
        )}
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
        <NativeDisclosure
          label={m.conversation_about() + (speaker.kind === 'agent' ? ' · ' + m.conversation_generation() : '')}
        >
          {speaker.kind === 'agent' && (
            <ModelFields generation={message.generation} change={(generation) => update({ ...message, generation })} />
          )}
          <Subjects
            label={m.conversation_about()}
            multiple
            ids={message.subjectIds ?? []}
            change={(subjectIds) => update({ ...message, subjectIds })}
          />
        </NativeDisclosure>
        {invalid && <p role="alert">{m.conversation_invalid()}</p>}
        <FormActions>
          <Button
            type="button"
            disabled={pending || !speaker.displayName.trim() || !hasDocumentContent(message.body)}
            onClick={apply}
          >
            {m.conversation_apply()}
          </Button>
          <Button type="button" variant="outline" onClick={() => departure.requestDiscard(cancel)}>
            {m.action_cancel()}
          </Button>
        </FormActions>
      </FormSection>
    </div>
  );
}

export function DraftEditor({
  branch,
  setBranch,
  conversation,
  change,
  turn,
  setTurn,
  disabled,
  review,
  initialFocus,
  landing,
  imported,
}: {
  landing: ArchiveFocus | undefined;
  imported: ArchiveFocus | undefined;
  initialFocus: string | undefined;
  review: ((ids: string[]) => void) | undefined;
  conversation: Conversation;
  change: (next: Conversation) => void;
  branch: string | undefined;
  setBranch: (id: string | undefined) => void;
  turn: number | null;
  setTurn: (index: number | null) => void;
  disabled: boolean;
}) {
  const [speakerId, chooseSpeaker] = useState('');
  const [resume, setResume] = useState(branch ?? initialFocus ?? imported?.id);
  const { messages, participants } = conversation;
  const speaker = participants.find((p) => p.id === speakerId) ?? participants[0];
  const canAdd = !disabled && messages.length < 2000;
  const leaf = branch ? messages.findIndex((item) => item.id === branch) : -1;
  function edit(index: number, origin?: string) {
    setResume(origin);
    setTurn(index);
  }
  function inspect(id: string | undefined) {
    setResume(id ?? branch);
    setBranch(id);
  }
  if (turn !== null)
    return (
      <EditTurn
        conversation={conversation}
        index={turn}
        parent={resume ?? messages.at(-1)?.id}
        done={(next) => {
          change(next);
          setResume(next.messages[turn]?.id);
          setBranch(undefined);
          setTurn(null);
        }}
        cancel={() => setTurn(null)}
      />
    );
  return (
    <>
      {branch ? (
        <div className={row + ' border-y py-2'}>
          <Button type="button" variant="ghost" onClick={() => inspect(undefined)}>
            <ArrowLeft aria-hidden />
            {m.library_annotation_back()}
          </Button>
          <span className={help}>
            {m.conversation_branch()} · #{leaf + 1}
          </span>
          <Button type="button" variant="outline" disabled={!canAdd} onClick={() => edit(messages.length, branch)}>
            <Plus aria-hidden />
            {m.graph_explore_continue()}
          </Button>
        </div>
      ) : (
        <>
          {!messages.length && (
            <>
              <p className={help}>{m.conversation_workspace_blank()}</p>
              <TextField
                label={m.thread_title_label()}
                value={conversation.title}
                change={(title) => change({ ...conversation, title })}
              />
            </>
          )}
          <div className={row}>
            <Button
              type="button"
              variant={!messages.length ? 'default' : 'outline'}
              disabled={!canAdd}
              onClick={() => edit(messages.length)}
            >
              <Plus aria-hidden />
              {m.conversation_add()}
            </Button>
            {speaker && (
              <Dialog>
                <DialogTrigger render={<Button type="button" variant="ghost" disabled={disabled} />}>
                  {m.subject_details()}
                </DialogTrigger>
                <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
                  <DialogTitle>{m.subject_details()}</DialogTitle>
                  <fieldset className="grid min-w-0 gap-4" disabled={disabled}>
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
                    <SelectField
                      label={m.conversation_participant()}
                      value={speaker.id}
                      change={chooseSpeaker}
                      disabled={disabled}
                      options={participants.map((p) => [p.id, p.displayName])}
                    />
                    <Participant
                      key={speaker.id}
                      speaker={speaker}
                      change={(next) =>
                        change({
                          ...conversation,
                          participants: participants.map((item) => (item.id === next.id ? next : item)),
                        })
                      }
                    />
                  </fieldset>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </>
      )}
      {!!messages.length && (
        <Transcript
          key={branch ?? ''}
          conversation={conversation}
          heading={false}
          archiveMatch={branch ? (branch === landing?.id ? landing : undefined) : (landing ?? imported)}
          author={{
            branch,
            focus: resume,
            showInDraft(id) {
              setResume(id);
              setBranch(undefined);
            },
          }}
          selection={review && { kind: 'review', choose: review }}
          actions={(message, index) => (
            <div className={row}>
              <Button
                size="sm"
                type="button"
                disabled={disabled}
                variant="ghost"
                onClick={() => edit(index, message.id)}
              >
                <Pencil aria-hidden />
                {m.conversation_edit_message()}
              </Button>
              {!branch && (
                <Button size="sm" type="button" variant="ghost" disabled={disabled} onClick={() => inspect(message.id)}>
                  <GitBranch aria-hidden />
                  {m.conversation_workspace_branch()}
                </Button>
              )}
            </div>
          )}
        />
      )}
    </>
  );
}

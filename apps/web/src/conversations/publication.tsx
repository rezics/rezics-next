import {
  projectConversation,
  type Conversation,
  type ConversationDraft,
  type ConversationSelection,
} from '@rezics/document/conversation';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Command, Preview } from './actions';
import { branchIds } from './addresses';
import { help, row } from './common';
import { CheckField, TextField } from './fields';
import { ExportConversation, Transcript } from './transcript';

type Props = {
  source: { draft: ConversationDraft; preview: Preview | undefined; clear: () => void } | { local: Conversation };
  disabled: boolean;
  send: (action: Command) => void;
  cancel: () => void;
};
export function Publication({ source, disabled, send, cancel }: Props) {
  const [localPreview, setLocalPreview] = useState<Conversation>();
  const [invalid, setInvalid] = useState(false);
  const conversation = 'local' in source ? source.local : source.draft.conversation;
  const preview = 'local' in source ? localPreview : source.preview?.conversation;
  const previewTitle = 'local' in source ? m.conversation_local_preview() : m.conversation_public_preview();
  const { messages } = conversation;
  const [selection, update] = useState<ConversationSelection>({
    title: conversation.title,
    anonymous: true,
    edited: !!conversation.edited,
    messageIds: messages.map((message) => message.id),
  });
  const [permission, confirm] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' });
  }, [preview]);
  const selected = new Set(selection.messageIds);
  const replacements = selection.replacements ?? [];
  const change = (patch: Partial<ConversationSelection>) => update({ ...selection, ...patch });
  function prepare() {
    if ('draft' in source) {
      send({ kind: 'preview', id: source.draft.id, expectedRevisionId: source.draft.revisionId, selection });
      return;
    }
    try {
      setLocalPreview(projectConversation(source.local, selection));
      setInvalid(false);
    } catch {
      setInvalid(true);
    }
  }
  function publish() {
    if (!('draft' in source) || !source.preview || !permission) return;
    send({
      kind: 'publish',
      id: source.draft.id,
      expectedRevisionId: source.draft.revisionId,
      expectedPublicationId: source.draft.publicationId,
      selection,
      permissionConfirmed: true,
      previewSha256: source.preview.previewSha256,
    });
  }
  function toggled(messageId: string, checked: boolean) {
    if (checked) selected.add(messageId);
    else selected.delete(messageId);
    change({ messageIds: messages.filter((message) => selected.has(message.id)).map((message) => message.id) });
  }
  return (
    <div ref={top} className="scroll-mt-24">
      {preview ? (
        <FormSection title={previewTitle} description={m.conversation_review_warning()}>
          <div className={row}>
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                if ('local' in source) setLocalPreview(undefined);
                else source.clear();
                confirm(false);
              }}
            >
              {m.contribute_back()}
            </Button>
            <ExportConversation conversation={preview} />
          </div>
          <Transcript conversation={preview} />
          {'draft' in source && source.draft.publicationId && (
            <p className={help}>{m.conversation_replace_warning()}</p>
          )}
          {'draft' in source && (
            <CheckField disabled={disabled} label={m.conversation_permission()} value={permission} change={confirm} />
          )}
          <FormActions>
            {'local' in source ? (
              <Button type="button" disabled={disabled} onClick={() => send({ kind: 'create', conversation: preview })}>
                {m.conversation_save_excerpt()}
              </Button>
            ) : (
              <Button type="button" disabled={disabled || !permission} onClick={publish}>
                {m.conversation_publish()}
              </Button>
            )}
            <Button type="button" variant="outline" disabled={disabled} onClick={cancel}>
              {m.action_cancel()}
            </Button>
          </FormActions>
        </FormSection>
      ) : (
        <FormSection
          title={'local' in source ? m.conversation_prepare() : m.conversation_select()}
          description={m.conversation_review_warning()}
        >
          <TextField
            label={'local' in source ? m.thread_title_label() : m.conversation_public_title()}
            value={selection.title}
            change={(title) => change({ title })}
          />
          <div className={row}>
            <CheckField
              label={m.conversation_anonymous()}
              value={selection.anonymous}
              change={(anonymous) => change({ anonymous })}
            />
            <CheckField
              label={m.conversation_edited()}
              disabled={!!conversation.edited || replacements.length > 0}
              value={selection.edited}
              change={(edited) => change({ edited })}
            />
          </div>
          {selection.anonymous && <p className={help}>{m.conversation_alias_help()}</p>}
          {replacements.map((pair, i) => (
            <div className="grid gap-2" key={i}>
              <FormFields>
                <TextField
                  label={m.conversation_find()}
                  limit={256}
                  value={pair.find}
                  change={(find) =>
                    change({ replacements: replacements.map((p, j) => (i === j ? { ...p, find } : p)) })
                  }
                />
                <TextField
                  label={m.conversation_replace()}
                  limit={256}
                  value={pair.replace}
                  change={(replace) =>
                    change({ replacements: replacements.map((p, j) => (i === j ? { ...p, replace } : p)) })
                  }
                />
              </FormFields>
              <Button
                type="button"
                variant="outline"
                className="justify-self-start"
                onClick={() => change({ replacements: replacements.filter((_, j) => i !== j) })}
              >
                {m.condition_remove()}
              </Button>
            </div>
          ))}
          <div className={row}>
            <Button
              type="button"
              variant="outline"
              disabled={replacements.length >= 32}
              onClick={() => change({ replacements: [...replacements, { find: '', replace: '' }], edited: true })}
            >
              {m.conversation_redaction()}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => change({ messageIds: selected.size === messages.length ? [] : messages.map((p) => p.id) })}
            >
              {selected.size === messages.length ? m.conversation_clear() : m.board_layout_all()}
            </Button>
            <span className={help} role="status">
              {selected.size} / {messages.length}
            </span>
          </div>
          {invalid && <p role="alert">{m.conversation_invalid()}</p>}
          <FormActions>
            <Button
              type="button"
              disabled={disabled || !selection.title.trim() || !selected.size || replacements.some((p) => !p.find)}
              onClick={prepare}
            >
              {previewTitle}
            </Button>
            <Button type="button" disabled={disabled} variant="outline" onClick={cancel}>
              {m.action_cancel()}
            </Button>
          </FormActions>
          <Transcript
            conversation={conversation}
            heading={false}
            actions={(message, index) => (
              <div className={row}>
                <CheckField
                  disabled={disabled}
                  label={m.conversation_include({ number: String(index + 1) })}
                  value={selected.has(message.id)}
                  change={(checked) => toggled(message.id, checked)}
                />
                {message.parentId && (
                  <Button
                    type="button"
                    disabled={disabled}
                    variant="outline"
                    onClick={() => change({ messageIds: branchIds(messages, message.id) })}
                  >
                    {m.conversation_select_branch()}
                  </Button>
                )}
              </div>
            )}
          />
        </FormSection>
      )}
    </div>
  );
}

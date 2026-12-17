import type { ConversationDraft, ConversationSelection } from '@rezics/document/conversation';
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
  draft: ConversationDraft;
  disabled: boolean;
  send: (action: Command) => void;
  preview: Preview | undefined;
  clear: () => void;
  cancel: () => void;
};
export function Publication({ draft, disabled, send, preview, clear, cancel }: Props) {
  const { conversation, id, revisionId: expectedRevisionId, publicationId: expectedPublicationId } = draft;
  const { messages } = conversation;
  const [selection, update] = useState<ConversationSelection>({
    title: conversation.title,
    anonymous: true,
    edited: !!conversation.edited,
    messageIds: messages.map((message) => message.id),
  });
  const [permission, confirm] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => top.current?.scrollIntoView({ block: 'start' }), [preview]);
  const selected = new Set(selection.messageIds);
  const replacements = selection.replacements ?? [];
  const change = (patch: Partial<ConversationSelection>) => update({ ...selection, ...patch });
  function toggled(messageId: string, checked: boolean) {
    if (checked) selected.add(messageId);
    else selected.delete(messageId);
    change({ messageIds: messages.filter((message) => selected.has(message.id)).map((message) => message.id) });
  }
  return (
    <div ref={top} className="scroll-mt-24">
      {preview ? (
        <FormSection title={m.conversation_public_preview()} description={m.conversation_review_warning()}>
          <div className={row}>
            <Button
              type="button"
              variant="outline"
              disabled={disabled}
              onClick={() => {
                clear();
                confirm(false);
              }}
            >
              {m.contribute_back()}
            </Button>
            <ExportConversation conversation={preview.conversation} />
          </div>
          <Transcript conversation={preview.conversation} />
          {expectedPublicationId && <p className={help}>{m.conversation_replace_warning()}</p>}
          <CheckField disabled={disabled} label={m.conversation_permission()} value={permission} change={confirm} />
          <FormActions>
            <Button
              type="button"
              disabled={disabled || !permission}
              onClick={() =>
                send({
                  kind: 'publish',
                  id,
                  expectedRevisionId,
                  expectedPublicationId,
                  selection,
                  permissionConfirmed: true,
                  previewSha256: preview.previewSha256,
                })
              }
            >
              {m.conversation_publish()}
            </Button>
            <Button type="button" variant="outline" disabled={disabled} onClick={cancel}>
              {m.action_cancel()}
            </Button>
          </FormActions>
        </FormSection>
      ) : (
        <FormSection title={m.conversation_select()} description={m.conversation_review_warning()}>
          <TextField
            label={m.conversation_public_title()}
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
          <FormActions>
            <Button
              type="button"
              disabled={disabled || !selection.title.trim() || !selected.size || replacements.some((p) => !p.find)}
              onClick={() => send({ kind: 'preview', id, expectedRevisionId, selection })}
            >
              {m.conversation_public_preview()}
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

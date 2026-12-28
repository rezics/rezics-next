import {
  projectConversation,
  type Conversation,
  type ConversationDraft,
  type ConversationSelection,
} from '@rezics/document/conversation';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { Command, Preview } from './actions';
import { initialMessageIds, SelectionForm } from './selection-form';
import { help, row } from './common';
import { CheckField } from './fields';
import { ExportConversation, Transcript } from './transcript';

type Props = {
  source:
    | { draft: ConversationDraft; preview: Preview | undefined; clear: () => void }
    | { local: Conversation; textOnly?: boolean };
  initialSelection?: string[] | undefined;
  disabled: boolean;
  send: (action: Command) => void;
  cancel: () => void;
};
export function Publication({ source, initialSelection, disabled, send, cancel }: Props) {
  const [localPreview, setLocalPreview] = useState<Conversation>();
  const [invalid, setInvalid] = useState(false);
  const conversation = 'local' in source ? source.local : source.draft.conversation;
  const preview = 'local' in source ? localPreview : source.preview?.conversation;
  const previewTitle = 'local' in source ? m.conversation_local_preview() : m.conversation_public_preview();
  const textOnly = 'local' in source && source.textOnly;
  const [selection, update] = useState<ConversationSelection>(() => ({
    title: conversation.title,
    anonymous: true,
    edited: !!conversation.edited,
    messageIds: initialSelection ?? initialMessageIds(conversation),
  }));
  const [permission, confirm] = useState(false);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView({ block: 'start' });
  }, [preview]);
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
  return (
    <div ref={top} tabIndex={-1} className="scroll-mt-24 focus:outline-none">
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
            <ExportConversation privateCopy conversation={preview} />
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
        <SelectionForm
          savedSource={'draft' in source ? { id: source.draft.id, revisionId: source.draft.revisionId } : undefined}
          conversation={conversation}
          selection={selection}
          update={(next) => {
            setInvalid(false);
            update(next);
          }}
          heading={m.conversation_txt_choose()}
          description={'draft' in source ? m.conversation_txt_choice() : m.conversation_txt_local()}
          titleLabel={'local' in source ? m.thread_title_label() : m.conversation_public_title()}
          previewTitle={textOnly ? undefined : previewTitle}
          cancelLabel={m.action_cancel()}
          error={invalid ? m.conversation_invalid() : ''}
          disabled={disabled}
          prepare={textOnly ? undefined : prepare}
          cancel={cancel}
        />
      )}
    </div>
  );
}

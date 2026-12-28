import type { Conversation, ConversationSelection } from '@rezics/document/conversation';
import { FormActions, FormFields, FormSection } from '@rezics/ui/form-layout';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';
import { Check } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { branchIds } from './addresses';
import { help, row } from './common';
import { CheckField, TextField } from './fields';
import type { ArchiveFocus } from './archive-occurrence';
import type { SavedSource } from './draft-answer';
import { TranscriptReview } from './transcript-review';
import { Transcript } from './transcript';

// A directed reply does not choose a branch. Without a current turn, require
// an explicit choice whenever the parent graph has more than one endpoint.
export function initialMessageIds({ messages }: Conversation, currentId?: string) {
  if (currentId) return branchIds(messages, currentId);
  const parents = new Set(messages.flatMap((turn) => (turn.parentId ? [turn.parentId] : [])));
  return messages.length - parents.size > 1 ? [] : messages.map((turn) => turn.id);
}

type Props = {
  conversation: Conversation;
  selection: ConversationSelection;
  update: (next: ConversationSelection) => void;
  heading: ReactNode;
  description: ReactNode;
  titleLabel: string;
  previewTitle?: string | undefined;
  cancelLabel: string;
  visitor?: boolean;
  savedSource?: SavedSource | undefined;
  imported?: {
    currentId: string | undefined;
    sourceNotice?: string | undefined;
    match: number | undefined;
    passage?: ArchiveFocus['passage'];
    compare?: (index: number) => ReactNode;
  };
  error: string;
  disabled: boolean;
  prepare?: (() => void) | undefined;
  cancel: () => void;
};

// Selection always uses the source IDs. Only the reviewed projection may rename speakers and turns.
export function SelectionForm({
  conversation,
  selection,
  update,
  heading,
  description,
  titleLabel,
  previewTitle,
  cancelLabel,
  visitor = false,
  savedSource,
  imported,
  error,
  disabled,
  prepare,
  cancel,
}: Props) {
  const { messages } = conversation;
  const currentId = imported?.currentId;
  const match = imported?.match;
  const matchId = match !== undefined ? messages[match]!.id : undefined;
  const current = useMemo(() => (currentId ? branchIds(messages, currentId) : []), [currentId, messages]);
  const matchedBranch = useMemo(() => (matchId ? branchIds(messages, matchId) : []), [matchId, messages]);
  const isSelected = (ids: string[]) =>
    ids.length === selection.messageIds.length && ids.every((id, i) => id === selection.messageIds[i]);
  const original = isSelected(current);
  const matched = isSelected(matchedBranch);
  const summary = useRef<HTMLSpanElement>(null);
  const nextField = useRef<number | undefined>(undefined);
  const rules = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const peers = useMemo(
    () =>
      identityPeers(
        conversation.participants,
        (speaker) => speaker.id,
        (speaker) => [speaker.displayName],
      ),
    [conversation.participants],
  );
  const selected = new Set(selection.messageIds);
  const replacements = selection.replacements ?? [];
  const [optionsOpen, openOptions] = useState(
    () => !!error || !!replacements.length || selection.anonymous || selection.title !== conversation.title,
  );
  const duplicate = new Set(replacements.map((rule) => rule.find)).size !== replacements.length;
  useLayoutEffect(() => {
    if (nextField.current === undefined) return;
    const inputs = rules.current?.querySelectorAll('input');
    (inputs?.[nextField.current * 2] ?? add.current)?.focus();
    nextField.current = undefined;
  }, [replacements.length]);
  const change = (patch: Partial<ConversationSelection>) => update({ ...selection, ...patch });
  function toggled(messageId: string, checked: boolean) {
    if (checked) selected.add(messageId);
    else selected.delete(messageId);
    change({ messageIds: messages.filter((message) => selected.has(message.id)).map((message) => message.id) });
  }
  const pinPreview = messages.length > 6;
  const invalidRule = duplicate || replacements.some((p) => !p.find);
  const invalid = invalidRule || !selection.title.trim();
  const options = (
    <fieldset disabled={disabled} className="grid min-w-0 gap-3">
      {prepare && (
        <>
          <TextField label={titleLabel} value={selection.title} change={(title) => change({ title })} />
          <div className={row}>
            <CheckField
              label={m.conversation_anonymous()}
              disabled={disabled}
              value={selection.anonymous}
              change={(anonymous) => change({ anonymous })}
            />
            <CheckField
              label={m.conversation_edited()}
              disabled={
                disabled ||
                !!conversation.edited ||
                replacements.length > 0 ||
                (!!imported && selection.title !== conversation.title)
              }
              value={selection.edited || (!!imported && selection.title !== conversation.title)}
              change={(edited) => change({ edited })}
            />
          </div>
          {selection.anonymous && <p className={help}>{m.conversation_alias_help()}</p>}
        </>
      )}
      {replacements.length > 0 && <p className={help}>{m.conversation_import_replacement_help()}</p>}
      <div ref={rules} className="grid gap-4 empty:hidden">
        {replacements.map((pair, i) => (
          <div className="grid gap-2" key={i}>
            <FormFields>
              <TextField
                label={m.conversation_import_literal()}
                limit={256}
                value={pair.find}
                change={(find) => change({ replacements: replacements.map((p, j) => (i === j ? { ...p, find } : p)) })}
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
              disabled={disabled}
              className="justify-self-start"
              onClick={() => {
                nextField.current = i;
                change({ replacements: replacements.filter((_, j) => i !== j) });
              }}
            >
              {m.condition_remove()}
            </Button>
          </div>
        ))}
      </div>
      {duplicate && <p role="alert">{m.conversation_import_duplicate()}</p>}
      <div className={row}>
        <Button
          type="button"
          variant="outline"
          ref={add}
          disabled={disabled || replacements.length >= 32}
          onClick={() => {
            nextField.current = replacements.length;
            change({ replacements: [...replacements, { find: '', replace: '' }], edited: true });
          }}
        >
          {m.conversation_redaction()}
        </Button>
      </div>
    </fieldset>
  );
  const cancelButton = (
    <Button type="button" disabled={disabled} variant="outline" className="ui-control shrink" onClick={cancel}>
      {cancelLabel}
    </Button>
  );
  return (
    <FormSection
      title={
        imported ? (
          <span className={row + ' justify-between'}>
            {heading}
            {cancelButton}
          </span>
        ) : (
          heading
        )
      }
      description={description}
      className="gap-3 sm:gap-4 [&_article]:scroll-mt-52 sm:[&_article]:scroll-mt-40"
    >
      {imported ? (
        <NativeDisclosure
          label={m.conversation_import_options()}
          open={optionsOpen}
          onToggle={(event) => openOptions(event.currentTarget.open)}
        >
          {options}
        </NativeDisclosure>
      ) : (
        options
      )}
      <div className={row}>
        {matchId && match !== undefined && matchedBranch.length > 1 && (
          <Button
            type="button"
            variant="outline"
            className="ui-control shrink"
            disabled={disabled}
            aria-pressed={isSelected([matchId])}
            onClick={() => change({ messageIds: [matchId] })}
          >
            {isSelected([matchId]) && <Check aria-hidden />}
            {m.conversation_compare_select({ turns: '#' + (match + 1) })}
          </Button>
        )}
        {matchId && match !== undefined && (
          <Button
            type="button"
            variant="outline"
            className="ui-control shrink"
            disabled={disabled}
            aria-pressed={matched}
            onClick={() => change({ messageIds: matchedBranch })}
          >
            {matched && <Check aria-hidden />}
            {m.conversation_archive_select({ number: String(match + 1) })}
          </Button>
        )}
        {currentId && currentId !== matchId && current.length < messages.length && (
          <Button
            type="button"
            variant="outline"
            className="ui-control shrink"
            aria-pressed={original}
            disabled={disabled}
            onClick={() => change({ messageIds: current })}
          >
            {original && <Check aria-hidden />}
            {m.conversation_import_current({ number: String(messages.findIndex((turn) => turn.id === currentId) + 1) })}
          </Button>
        )}
        {selected.size < messages.length && (
          <Button
            type="button"
            variant="outline"
            className="ui-control shrink"
            disabled={disabled}
            onClick={() => change({ messageIds: messages.map((p) => p.id) })}
          >
            {m.conversation_import_all()}
          </Button>
        )}
        {!!selected.size && (
          <Button
            type="button"
            variant="ghost"
            className="ui-control shrink"
            disabled={disabled}
            onClick={() => change({ messageIds: [] })}
          >
            {m.conversation_clear()}
          </Button>
        )}
      </div>

      {imported && invalid && !optionsOpen && <p role="alert">{m.conversation_import_projection_error()}</p>}
      {error && <p role="alert">{error}</p>}
      <FormActions
        className={
          pinPreview
            ? 'sticky top-[var(--shell-header-height,0px)] z-10 self-start border-y bg-background py-1'
            : undefined
        }
      >
        <TranscriptReview
          visitor={visitor}
          sourceNotice={imported?.sourceNotice}
          savedSource={savedSource}
          conversation={conversation}
          selection={selection}
          disabled={disabled || invalidRule || !selected.size}
        />
        {prepare && (
          <Button
            type="button"
            className="ui-control shrink"
            disabled={disabled || invalid || !selected.size}
            onClick={prepare}
          >
            {previewTitle}
          </Button>
        )}
        <span className={help} ref={summary} tabIndex={-1} role="status">
          {m.conversation_import_selected({ count: String(selected.size), total: String(messages.length) })}
          {selected.size > 0 && selected.size <= 3 && selected.size < messages.length && (
            <bdi>
              {' '}
              · {messages.flatMap((message, i) => (selected.has(message.id) ? ['#' + (i + 1)] : [])).join(' + ')}
            </bdi>
          )}
        </span>
        {!imported && cancelButton}
      </FormActions>
      <Transcript
        conversation={conversation}
        heading={false}
        archiveMatch={matchId ? { id: matchId, ...(imported?.passage && { passage: imported.passage }) } : undefined}
        selection={
          disabled
            ? undefined
            : {
                kind: 'select',
                choose(messageIds) {
                  change({ messageIds });
                  summary.current?.focus({ preventScroll: true });
                  summary.current?.scrollIntoView({ block: 'center' });
                },
              }
        }
        actions={(message, index) => (
          <div className={row}>
            <CheckField
              disabled={disabled}
              label={m.conversation_include({ number: String(index + 1) })}
              value={selected.has(message.id)}
              change={(checked) => toggled(message.id, checked)}
            />
            {imported?.compare?.(index)}
            {peers.has(message.participantId) && (
              <ResourceIdentifier
                value={message.participantId}
                peers={peers.get(message.participantId)}
                label={m.conversation_participant()}
              />
            )}
            {message.parentId && (
              <Button
                type="button"
                disabled={disabled}
                variant="outline"
                className="ui-control shrink"
                onClick={() => change({ messageIds: branchIds(messages, message.id) })}
              >
                {m.conversation_select_branch()}
              </Button>
            )}
          </div>
        )}
      />
    </FormSection>
  );
}

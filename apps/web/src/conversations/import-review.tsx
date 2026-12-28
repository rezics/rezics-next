import { archiveOccurrences, archiveText } from '@rezics/conversation-export';
import type { DocumentNode } from '@rezics/document';
import type { Conversation, ConversationMessage, ConversationSelection } from '@rezics/document/conversation';
import { skippedWritingBlocks } from '@rezics/document/conversation-import';
import { FormActions, FormSection } from '@rezics/ui/form-layout';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { AlertTriangle, ChevronLeft, ChevronRight, Download, Pencil } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IdentifierDetail } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { archiveExcerpt, type ArchiveFocus } from './archive-occurrence';
import type { ArchiveRow, Imported } from './archive.worker';
import { PickButton, type PickControl } from './archive-picks';
import { help, row } from './common';
import { downloadConversation } from './download';
import { archiveReader } from './import-read';
import { initialMessageIds, SelectionForm } from './selection-form';
import { Transcript } from './transcript';

export function importDeparture(keepImport = false) {
  const title = m.conversation_import_discard();
  const unsaved = m.conversation_import_lost();
  return {
    title,
    unsaved,
    pending: unsaved,
    discardTitle: keepImport ? m.conversation_import_discard_changes() : title,
    discardUnsaved: keepImport ? m.conversation_import_discard_help() : unsaved,
    discardAction: keepImport ? m.studio_workspace_discard() : m.conversation_import_clear(),
  };
}

function sourceNotice(item: Pick<Imported, 'warnings'> | undefined) {
  return item?.warnings.includes(skippedWritingBlocks) ? m.conversation_import_writing_blocks() : undefined;
}

export function ImportWarnings({
  warnings,
  item,
}: {
  warnings: string[];
  item?: Pick<Imported, 'warnings' | 'media'>;
}) {
  const notice = sourceNotice(item);
  const notes = item?.warnings.filter((warning) => warning !== skippedWritingBlocks) ?? [];
  if (!notice && !warnings.length && !notes.length && !item?.media) return null;
  return (
    <div className="flex min-w-0 items-start gap-2 text-sm leading-relaxed">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">
        {notice && <p>{notice}</p>}
        {!!warnings.length && !notes.length && <p>{m.conversation_import_partial()}</p>}
        {!!notes.length && <p>{m.conversation_import_incomplete()}</p>}
        {!!item?.media && <p>{m.conversation_import_media({ count: String(item.media) })}</p>}
        {!!(warnings.length + notes.length) && (
          <NativeDisclosure label={m.conversation_import_details()}>
            <ul lang="en" className="grid list-disc gap-1 ps-5">
              {[...notes, ...warnings].map((message, i) => (
                <li key={i}>{message}</li>
              ))}
            </ul>
          </NativeDisclosure>
        )}
      </div>
    </div>
  );
}

export function ArchiveTurn({ entry }: { entry: ArchiveRow }) {
  const { before, match, after } = entry.excerpt;
  return (
    <>
      {(before || match) && (
        <bdi className="font-normal text-foreground">
          {before}
          {match && <strong>{match}</strong>}
          {after}
          {entry.repeated && <span className={help}> · {m.conversation_archive_repeated()}</span>}
        </bdi>
      )}
      <span className={help + ' font-normal'}>
        {entry.source && (
          <>
            <bdi>{entry.source}</bdi> ·{' '}
          </>
        )}
        {entry.date ? (
          <time dateTime={entry.date}>
            {new Date(entry.date).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'short' })}
          </time>
        ) : (
          m.rwcreatedate_unknown()
        )}
        {' · '}
        {m.conversation_message()}{' '}
        <bdi>
          #{entry.turn + 1} / {entry.count}
        </bdi>
        {entry.current !== undefined && (
          <> · {entry.current ? m.conversation_archive_current() : m.conversation_archive_other()}</>
        )}
      </span>
    </>
  );
}

type Props = {
  item: Imported;
  entry: ArchiveRow | undefined;
  matched: boolean;
  control: PickControl | undefined;
  review: { index: number; turns: number[]; side: 'A' | 'B' } | undefined;
  warnings: string[];
  back: () => void;
  action:
    | { start: (copy: Conversation, warning: boolean, focus?: ArchiveFocus) => void }
    | { clear: () => void; resume: ReactNode };
};

function initialSelection(
  { conversation, currentId }: Imported,
  anonymous: boolean,
  matched: boolean,
): ConversationSelection {
  return {
    title: conversation.title,
    edited: !!conversation.edited,
    anonymous,
    messageIds: matched ? [] : initialMessageIds(conversation, currentId),
  };
}

export function ImportReview({ item, entry, matched, warnings, back, action, control, review }: Props) {
  const { conversation, currentId } = item;
  const visitor = 'clear' in action;
  const [initial] = useState(() => {
    const selection = initialSelection(item, visitor || !!review, matched);
    if (review) selection.messageIds = review.turns.map((turn) => conversation.messages[turn]!.id);
    return selection;
  });
  const leave = useRef(back);
  function depart(next: () => void) {
    leave.current = next;
    requestDiscard(next);
  }
  const [selection, update] = useState(initial);
  const [preview, show] = useState<Conversation>();
  const hit = matched && entry ? conversation.messages[entry.turn] : undefined;
  const phrase = entry?.excerpt.match;
  const matches = useMemo(() => (hit && phrase ? archiveOccurrences(hit, phrase) : undefined), [hit, phrase]);
  const [occurrence, step] = useState(0);
  const passage = matches && { start: matches.offsets[occurrence]!, length: matches.length };
  // Source IDs may have been replaced with aliases. Projection keeps source order.
  const landing = useMemo<ArchiveFocus | undefined>(() => {
    if (!preview || !hit) return;
    const projected = preview.messages[selection.messageIds.indexOf(hit.id)];
    if (!projected) return;
    if (matches && archiveText(projected) === matches.text) {
      return { id: projected.id, passage: { start: matches.offsets[occurrence]!, length: matches.length } };
    }
    return { id: projected.id };
  }, [preview, hit, selection.messageIds, matches, occurrence]);
  const [working, wait] = useState(false);
  const [exportError, failExport] = useState(false);
  const [error, report] = useState('');
  const [reader] = useState(archiveReader);
  const area = useRef<HTMLDivElement>(null);
  const { requestDiscard, release } = useAuthoringDeparture(
    selection !== initial,
    false,
    'selection',
    () => leave.current(),
    reader.stop,
    undefined,
    importDeparture(!!(control || review)),
  );
  const warning = !!(item.warnings.length || item.media || warnings.length);
  const notice = sourceNotice(item);

  useEffect(() => reader.stop, [reader]);
  useLayoutEffect(() => {
    area.current?.focus({ preventScroll: true });
    area.current?.scrollIntoView({ block: 'start' });
  }, [preview, working]);

  function download(copy: Conversation) {
    try {
      downloadConversation(copy, 'json', review?.side);
      failExport(false);
    } catch {
      failExport(true);
    }
  }
  function prepare() {
    failExport(false);
    report('');
    wait(true);
    reader.read(
      {
        kind: 'preview',
        visibleOnly: !!review,
        conversation,
        selection: {
          ...selection,
          edited: selection.edited || selection.title !== conversation.title,
        },
      },
      (result) => {
        reader.stop();
        wait(false);
        if (result.kind === 'preview') show(result.conversation);
        else report(m.conversation_import_projection_error());
      },
    );
  }

  return (
    <div
      ref={area}
      tabIndex={-1}
      data-import-status
      className="min-w-0 scroll-mt-[calc(var(--shell-header-height,4rem)+1rem)] outline-none"
    >
      {working ? (
        <div className={row}>
          <p role="status">{m.conversation_local_preview()}…</p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              reader.stop();
              wait(false);
            }}
          >
            {m.action_cancel()}
          </Button>
        </div>
      ) : preview ? (
        <FormSection
          title={
            review
              ? m.conversation_local_preview() +
                ' · #' +
                (review.index + 1) +
                ' · conversation-' +
                review.side +
                '.json'
              : m.conversation_local_preview()
          }
          description={
            <>
              {visitor ? m.conversation_visitor_leave() : m.conversation_import_handoff()}
              {notice && <span className="block">{notice}</span>}
            </>
          }
        >
          <div className={row}>
            <Button type="button" variant="outline" onClick={() => show(undefined)}>
              {m.contribute_back()}
            </Button>
            <Button type="button" variant={visitor ? 'default' : 'outline'} onClick={() => download(preview)}>
              <Download aria-hidden />
              {m.conversation_export()}
            </Button>
            {visitor && (
              <Button type="button" variant="ghost" onClick={action.clear}>
                {m.conversation_import_clear()}
              </Button>
            )}
            <span className={help}>
              {[
                selection.anonymous && m.conversation_anonymous(),
                preview.excerpt && m.conversation_excerpt(),
                preview.edited && m.conversation_edited(),
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
          {exportError && <p role="alert">{m.conversation_import_download_failed()}</p>}
          <p className={help}>
            {review ? m.conversation_pair_visible() : m.conversation_txt_full()}{' '}
            {selection.anonymous
              ? visitor
                ? m.conversation_visitor_aliases()
                : m.conversation_alias_help()
              : m.conversation_import_identifiers()}
          </p>
          {landing && matches && !landing.passage && (
            <p role="status" className={help}>
              {m.conversation_archive_changed()}
            </p>
          )}
          <Transcript
            conversation={preview}
            archiveMatch={landing}
            actions={(message) => <TurnDetails message={message} />}
          />
          <FormActions>
            {visitor ? (
              action.resume
            ) : (
              <Button
                type="button"
                className="ui-control shrink"
                onClick={() => {
                  release();
                  action.start(preview, warning, landing);
                }}
              >
                <Pencil aria-hidden />
                {m.conversation_import_open()}
              </Button>
            )}
          </FormActions>
        </FormSection>
      ) : (
        <SelectionForm
          visitor={visitor}
          conversation={conversation}
          selection={selection}
          update={(next) => {
            report('');
            update(next);
          }}
          heading={
            <span className="min-w-0 flex-1 basis-48">
              {review && <span className="text-muted-foreground">#{review.index + 1} · </span>}
              {entry && <span className="text-muted-foreground">#{entry.index + 1} · </span>}
              <bdi>{conversation.title}</bdi>
            </span>
          }
          description={
            <div className="grid gap-2">
              {review ? (
                <p>{m.conversation_pair_visible()}</p>
              ) : matched && entry ? (
                <div className="grid gap-1">
                  <div aria-live="polite" className="grid gap-1">
                    <ArchiveTurn
                      entry={
                        matches && passage
                          ? {
                              ...entry,
                              repeated: false,
                              excerpt: archiveExcerpt(matches.text, passage.start, passage.length),
                            }
                          : entry
                      }
                    />
                  </div>
                  {matches && matches.offsets.length > 1 && (
                    <div className={row}>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="ui-touch-target"
                        aria-label={m.editor_workbench_previous_match()}
                        onClick={() => step((occurrence + matches.offsets.length - 1) % matches.offsets.length)}
                      >
                        <ChevronLeft aria-hidden />
                      </Button>
                      <span role="status">
                        {m.editor_workbench_match_count({
                          current: String(occurrence + 1),
                          total: String(matches.offsets.length),
                        })}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="ui-touch-target"
                        aria-label={m.editor_workbench_next_match()}
                        onClick={() => step((occurrence + 1) % matches.offsets.length)}
                      >
                        <ChevronRight aria-hidden />
                      </Button>
                    </div>
                  )}
                  <p>{m.conversation_archive_review()}</p>
                </div>
              ) : (
                <p>
                  {conversation.source && (
                    <>
                      <bdi>{conversation.source}</bdi> ·{' '}
                    </>
                  )}
                  {!initial.messageIds.length
                    ? m.conversation_import_branches()
                    : m.conversation_import_selection_help()}
                </p>
              )}
              <ImportWarnings warnings={warnings} item={item} />
            </div>
          }
          titleLabel={m.thread_title_label()}
          previewTitle={m.conversation_local_preview()}
          cancelLabel={entry && !matched ? m.conversation_all() : m.contribute_back()}
          imported={{
            currentId,
            sourceNotice: notice,
            passage,
            match: review?.turns.at(-1) ?? (matched ? entry?.turn : undefined),
            ...(entry &&
              control && {
                compare: (turn: number) => (
                  <PickButton
                    disabled={false}
                    target={{ index: entry.index, turn }}
                    control={{
                      ...control,
                      choose: (target) => depart(() => control.choose(target)),
                    }}
                  />
                ),
              }),
          }}
          disabled={false}
          error={error}
          prepare={prepare}
          cancel={() => depart(back)}
        />
      )}
    </div>
  );
}

// Review link destinations as text. Resolving a Subject or following a link is
// outside import, even when a title looks like an ordinary attachment.
function TurnDetails({ message }: { message: ConversationMessage }) {
  const [open, setOpen] = useState(false);
  const urls = new Set<string>();
  function collect(node: DocumentNode) {
    for (const mark of node.marks ?? []) {
      if (mark.type === 'link' && typeof mark.attrs?.href === 'string') urls.add(mark.attrs.href);
    }
    node.content?.forEach(collect);
  }
  if (open) {
    collect(message.body.doc);
    for (const link of [...(message.references ?? []), ...(message.attachments ?? [])]) urls.add(link.url);
  }
  const { id, participantId, parentId, replyTo, addressedTo, generation } = message;
  return (
    <NativeDisclosure label={m.conversation_import_metadata()} onToggle={(event) => setOpen(event.currentTarget.open)}>
      {open && (
        <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
          <IdentifierDetail label={m.conversation_message()} value={id} />
          <IdentifierDetail label={m.conversation_participant()} value={participantId} />
          {parentId && <IdentifierDetail label={m.conversation_parent()} value={parentId} />}
          {replyTo && <IdentifierDetail label={m.conversation_reply()} value={replyTo} />}
          {addressedTo?.map((target) => (
            <IdentifierDetail key={target} label="@" value={target} />
          ))}
          {generation?.modelSubjectId && (
            <IdentifierDetail label={m.conversation_model()} value={generation.modelSubjectId} />
          )}
          {generation?.modelReleaseSubjectId && (
            <IdentifierDetail label={m.conversation_release()} value={generation.modelReleaseSubjectId} />
          )}
          {generation?.applicationSubjectId && (
            <IdentifierDetail label={m.conversation_app()} value={generation.applicationSubjectId} />
          )}
          {urls.size > 0 && (
            <div className="grid min-w-0 gap-1 sm:col-span-2">
              <dt className={help}>URL</dt>
              {[...urls].map((url) => (
                <dd key={url}>
                  <bdi>{url}</bdi>
                </dd>
              ))}
            </div>
          )}
        </dl>
      )}
    </NativeDisclosure>
  );
}

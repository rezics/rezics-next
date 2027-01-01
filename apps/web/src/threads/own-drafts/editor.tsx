import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import type { InteractiveAttachment } from '@rezics/operations/interactive-post';
import { useDiscussionForm } from '../discussion-form';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { DocumentSnapshot } from '@rezics/document';
import { OwnDraftCurrentPost } from './body-preview';
import { InlinePostEditor } from '../composer';
import {
  admittedOwnDraftAction,
  titleCandidate,
  type OwnDraftCommands,
  type OwnDraftEntry,
  type OwnDraftIdentity,
  type OwnDraftSelection,
  type OwnDraftReadback,
} from './model';
import type { SavedWriting } from '../local-writing-draft';

export function OwnDraftEditor({
  identity,
  entry,
  selection,
  source,
  sourceDate,
  browserWriting,
  commands,
  authority,
  current,
  onCancel,
  onAcknowledged,
  onRevisionReplacement,
}: {
  identity: OwnDraftIdentity;
  entry: OwnDraftEntry;
  selection: OwnDraftSelection;
  source: 'server' | 'browser';
  sourceDate: string;
  browserWriting: SavedWriting | null;
  commands: OwnDraftCommands;
  authority: object;
  current: () => boolean;
  onCancel: () => void;
  onAcknowledged: (action: 'save' | 'publish', title?: string) => void;
  onRevisionReplacement: () => void;
}) {
  const key = useRef(crypto.randomUUID());
  const controller = useRef<AbortController | null>(null);
  const uncertainPublication = useRef<string | null>(null);
  const [pending, setPending] = useState<{ signal: AbortSignal; observe: boolean } | null>(null);
  const uncertain = pending?.signal;
  const [lockedThread, setLockedThread] = useState<string>();
  const [readback, setReadback] = useState<{ sequence: number; result: OwnDraftReadback } | 'reading' | null>(null);
  const readVisit = useId();
  const readSequence = useRef(0);
  const { locale } = identity;
  const lastAction = useRef<'save' | 'publish'>('save');
  useLayoutEffect(() => () => controller.current?.abort(), []);
  const sourceHeading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (current()) sourceHeading.current?.focus();
  }, []);
  const allowPublish =
    lockedThread !== entry.threadId && !!admittedOwnDraftAction(entry, identity.accountId, 'publish');
  const publication = useDiscussionForm({
    realmId:
      allowPublish && entry.kind === 'discussion' && entry.documentKind === 'opening' ? entry.board.realmId : null,
    accountId: identity.accountId,
    current,
    promotion: true,
    disabled: !!uncertain,
  });
  const body = source === 'browser' ? browserWriting?.payload.body : selection.post.body;
  useVisibleRead(uncertain, body && pending?.observe && !readback ? 0 : null, () => {
    void readCurrent();
  });
  if (!body) return null;
  const mediaIds = source === 'server' ? entry.mediaIds : [];
  // The browser source chooses only the body. It cannot establish or replace a Thread title.
  const initialTitle =
    body.profile === 'blocks' &&
    titleCandidate(entry, identity.accountId) &&
    selection.revision === entry.revisionId &&
    selection.post.id === entry.id &&
    selection.post.threadId === entry.threadId &&
    selection.post.parentId === null &&
    selection.discussionTitle === entry.title
      ? selection.discussionTitle
      : undefined;
  // A current read never settles the editor's immutable request or changes its base revision.
  async function readCurrent() {
    if (!uncertain || uncertain.aborted || !current() || readback === 'reading') return;
    const sequence = ++readSequence.current;
    setReadback('reading');
    let result: OwnDraftReadback;
    try {
      result = await commands.readback(entry.id, uncertain);
    } catch {
      result = 'unavailable';
    }
    if (uncertain.aborted || !current() || sequence !== readSequence.current) return;
    setReadback({ sequence, result });
  }

  const submit =
    (writeAction: 'save' | 'publish') =>
    async ({
      body: next,
      title,
      revisionId,
      idempotencyKey,
      mediaIds: nextMedia,
      presentation,
      licence,
    }: {
      body: DocumentSnapshot;
      title?: string;
      revisionId: string;
      idempotencyKey: string;
      mediaIds: string[];
      presentation?: InteractiveAttachment | null;
      licence?: string;
    }) => {
      if (!current() || revisionId !== selection.revision)
        return { ok: false as const, reason: 'unavailable' as const };
      if (!admittedOwnDraftAction(entry, identity.accountId, writeAction === 'save' ? 'edit' : 'publish'))
        return { ok: false as const, reason: 'forbidden' as const };
      if (title !== undefined && (initialTitle === undefined || next.profile !== 'blocks'))
        return { ok: false as const, reason: 'invalid' as const };
      const request = new AbortController();
      const filing = writeAction === 'publish' ? publication.classification : undefined;
      const unknown = (observe = true) => {
        if (!request.signal.aborted && current()) {
          if (
            writeAction === 'publish' &&
            entry.board.realmId &&
            entry.documentKind === 'opening' &&
            entry.kind === 'discussion'
          )
            uncertainPublication.current = idempotencyKey;
          setPending({ signal: request.signal, observe });
        }
        return { ok: false as const, reason: 'unavailable' as const };
      };
      controller.current?.abort();
      controller.current = request;
      setPending(null);
      setReadback(null);
      lastAction.current = writeAction;
      try {
        const result = await commands.write(
          {
            action: writeAction,
            ...(filing ? { classification: filing } : {}),
            postId: entry.id,
            threadId: entry.threadId,
            body: next,
            ...(title === undefined ? {} : { title }),
            revisionId,
            idempotencyKey,
            mediaIds: nextMedia,
            ...(presentation === undefined ? {} : { presentation }),
            ...(licence ? { licence } : {}),
          },
          request.signal,
        );
        if (request.signal.aborted || !current()) return { ok: false as const, reason: 'unavailable' as const };
        // A denied replay cannot decide whether the first promotion was committed.
        if (!result.ok && (result.reason === 'unavailable' || uncertainPublication.current === idempotencyKey))
          return unknown(result.reason === 'unavailable' && result.retryAfter === undefined);
        if (!result.ok && result.reason === 'thread-locked') setLockedThread(entry.threadId);
        if (!result.ok && result.reason === 'stale' && result.currentPost) {
          const post = result.currentPost;
          if (
            post.availability !== 'available' ||
            !('authorId' in post) ||
            post.id !== entry.id ||
            post.threadId !== entry.threadId ||
            post.authorId !== identity.accountId ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(post.revisionId)
          )
            return { ok: false as const, reason: 'stale' as const };
        }
        return result;
      } catch {
        return unknown();
      }
    };

  const startedFrom = source === 'server' ? m.own_drafts_started_server() : m.own_drafts_started_browser();
  return (
    <section aria-label={startedFrom}>
      <h2 ref={sourceHeading} tabIndex={-1} className="mb-3 scroll-mt-24 text-sm text-muted-foreground">
        {startedFrom} · {sourceDate}
      </h2>
      <InlinePostEditor
        reviewScope={
          entry.documentKind === 'opening' && entry.kind === 'discussion' && entry.subjectIds.length === 1
            ? { subjectId: entry.subjectIds[0]!, placeId: entry.board.realmId ?? PAGE_GLOBAL_CONTEXT }
            : undefined
        }
        initialBody={body}
        initialTitle={initialTitle}
        initialMediaIds={mediaIds}
        interactiveEdit={
          selection.interactivePilot || selection.post.presentation
            ? {
                presentation: selection.post.presentation,
                licence: selection.post.licence,
                subjectIds: entry.subjectIds,
                title: selection.discussionTitle,
              }
            : undefined
        }
        ownDraftContext={{
          publication,
          previewContext: [
            ...(initialTitle === undefined ? [entry.title ?? m.own_drafts_no_title()] : []),
            entry.board.title ?? m.own_drafts_board_unavailable(),
            startedFrom,
            sourceDate,
          ].join(' · '),
          postId: entry.id,
          threadId: entry.threadId,
          subjectIds: entry.subjectIds,
        }}
        inspectionAdmission={{ authority, current }}
        revisionId={selection.revision}
        idempotencyKey={key.current}
        containerId={entry.threadId}
        allowPublish={allowPublish}
        onCancel={onCancel}
        onRevisionReplacement={onRevisionReplacement}
        onSubmit={submit('save')}
        onPublish={submit('publish')}
        onSuccess={(_post, submittedTitle) => {
          if (!current()) return;
          onAcknowledged(lastAction.current, submittedTitle);
        }}
      />
      {uncertain ? (
        <div className="mt-3 min-w-0 space-y-3">
          <p className="text-sm text-muted-foreground">{m.own_drafts_write_recovery_hint({}, { locale })}</p>
          {(!pending?.observe && readback === null) ||
          (readback && readback !== 'reading' && readback.result === 'unavailable') ? (
            <Button type="button" variant="outline" className="ui-control" onClick={readCurrent}>
              {m.own_drafts_readback({}, { locale })}
            </Button>
          ) : null}
          {readback === 'reading' ? (
            <p role="status">{m.own_drafts_readback_reading({}, { locale })}</p>
          ) : readback && typeof readback.result === 'object' ? (
            <OwnDraftCurrentPost
              key={readback.sequence}
              compact
              readback={readback.result}
              visitKey={JSON.stringify([readVisit, readback.sequence, entry.id, readback.result.revision])}
              locale={locale}
              current={() => !uncertain.aborted && readSequence.current === readback.sequence && current()}
            />
          ) : readback ? (
            <p role="status">{m.thread_edit_current_unavailable({}, { locale })}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

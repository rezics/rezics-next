import {
  branchIds,
  parseConversation,
  forkConversation,
  type Conversation,
  type ConversationDraft,
  type PublishedConversation,
} from '@rezics/document/conversation';
import { useNavigate } from '@tanstack/react-router';
import { Menu } from '@rezics/ui/menu';
import { ExternalLink, LockKeyhole, BookOpen } from 'lucide-react';
import { PageHeading } from '../shell/page-heading';
import { CopyLink } from '../media/copy-link';
import { ResourceIdentifier } from '../resource-identifier';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { sendConversation, type Command, type Failure, type Preview, type Viewer } from './actions';
import { readingHref, studioHref } from './addresses';
import { draftDepartureMessages, failure, help, LocalConversation, row, textLink } from './common';
import { DraftEditor } from './editor';
import { CurrentDraft } from './current-draft';
import type { ArchiveFocus } from './archive-occurrence';
import { ImportForm } from './import-form';
import { ExportConversation } from './transcript';
import { Publication } from './publication';

type StudioProps = {
  viewer: Viewer;
  draft?: ConversationDraft;
  initial?: Conversation;
  landing?: ArchiveFocus | undefined;
  imported?: ArchiveFocus | undefined;
  warning?: boolean;
  blank?: boolean;
  withdrawn?: (revisionId: string) => void;
  showWithdrawal?: boolean;
};
type Intent = { action: Command; key: string };
type Mode = 'edit' | 'publication' | 'withdraw' | 'discard';

function Workspace({ viewer, draft, initial, landing, imported, warning, withdrawn, showWithdrawal }: StudioProps) {
  const locale = getLocale();
  const navigate = useNavigate();
  const [saved, setSaved] = useState(draft);
  const [conversation, change] = useState(() => draft?.conversation ?? initial!);
  const [mode, setMode] = useState<Mode>('edit');
  // Keep the shared prompt as the return destination if a comparison review is cancelled.
  const [excerpt, setExcerpt] = useState<string[]>();
  const [branch, setBranch] = useState(landing?.id);
  const [turn, setTurn] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview>();
  const [error, report] = useState<Failure>();
  const [pending, setPending] = useState<Command['kind']>();
  const busy = !!pending;
  const [retry, setRetry] = useState<Intent>();
  const [notice, announce] = useState(() => (showWithdrawal ? m.knowledge_publication_withdrawn() : ''));
  const operation = useRef<AbortController | null>(null);
  const status = useRef<HTMLDivElement>(null);
  const locked = busy || !!retry;
  const dirty = saved ? conversation !== saved.conversation : !!(conversation.messages.length || conversation.title);
  const published =
    saved?.publicId && saved.publicationId
      ? readingHref(locale, { id: saved.publicId, revisionId: saved.publicationId })
      : undefined;
  const ready = !!conversation.messages.length && !!conversation.title.trim();
  const stale = error === 'stale';
  const departure = useAuthoringDeparture(
    dirty || locked || mode === 'publication',
    locked,
    saved?.revisionId ?? 'new',
    undefined,
    () => operation.current?.abort(),
    undefined,
    draftDepartureMessages(),
  );
  useLoadingFeedback(busy);
  useEffect(() => () => operation.current?.abort(), []);
  useEffect(() => {
    if (error || notice) status.current?.scrollIntoView({ block: 'nearest' });
  }, [error, notice]);
  function reset() {
    setMode('edit');
    setPreview(undefined);
    report(undefined);
    announce('');
  }
  const canReview = !locked && !!conversation.messages.length;
  const textOnly = stale || !ready || (!!saved && dirty);
  function review(ids?: string[]) {
    if (!canReview) return;
    if (!stale) reset();
    setExcerpt(ids);
    setMode('publication');
  }
  function send(action: Command) {
    if (!locked) void run({ action, key: crypto.randomUUID() });
  }
  async function run(intent: Intent) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setPending(intent.action.kind);
    report(undefined);
    announce('');
    const result = await sendConversation(viewer, intent.key, intent.action, controller.signal);
    if (controller.signal.aborted) return;
    operation.current = null;
    setPending(undefined);
    setRetry(undefined);
    if (!result.ok) {
      report(result.reason);
      if (result.reason === 'uncertain') setRetry(intent);
      if (result.reason === 'stale') resetPreview();
      return;
    }
    const value = result.value;
    if ('previewSha256' in value) {
      setPreview(value);
      return;
    }
    if (intent.action.kind === 'discard') {
      departure.release();
      void navigate({ to: '/studio/conversations', search: {}, replace: true });
      return;
    }
    if (intent.action.kind === 'withdraw') {
      // Withdrawal fences previews even if a different device changed the private head.
      // Read that head before allowing further edits under the returned revision.
      departure.release();
      if (withdrawn) withdrawn(value.revisionId);
      else window.location.replace(studioHref(locale, value.id));
      return;
    }
    reset();
    setExcerpt(undefined);
    if ('conversation' in value) {
      if (intent.action.kind === 'create') setBranch(undefined);
      setSaved(value);
      change(value.conversation);
      announce(m.conversation_saved());
      if (intent.action.kind === 'create') {
        departure.release();
        void navigate({ to: '/studio/conversations', search: { draftId: value.id }, replace: true });
      }
    } else if (saved) {
      setBranch(undefined);
      setSaved({ ...saved, ...value });
      announce(m.conversation_published());
    }
  }
  function resetPreview() {
    setMode('edit');
    setPreview(undefined);
  }
  function save(copy = false) {
    try {
      parseConversation(conversation);
      send(
        saved && !copy
          ? { kind: 'update', id: saved.id, expectedRevisionId: saved.revisionId, conversation }
          : { kind: 'create', conversation },
      );
    } catch {
      report('invalid');
    }
  }
  if (error === 'missing' || error === 'denied')
    return (
      <div className={row}>
        <p role="alert">{failure(error)}</p>
        <a className={textLink} href={studioHref(locale)}>
          {m.knowledge_retry()}
        </a>
      </div>
    );
  return (
    <LocalConversation value={!saved || (mode === 'publication' && !preview)}>
      <header className="grid min-w-0 gap-2">
        <PageHeading>{conversation.title.trim() || m.conversation_create()}</PageHeading>
        <div className={row + ' ' + help}>
          <LockKeyhole className="size-4" aria-hidden />
          {m.studio_workspace_private_draft()}
          {dirty && <span>· {m.studio_workspace_unsaved()}</span>}
          {saved && <ResourceIdentifier label={m.studio_workspace_private_draft()} value={saved.id} />}
          {conversation.forkOf && (
            <a
              className={textLink}
              target="_blank"
              rel="noopener noreferrer"
              href={readingHref(locale, conversation.forkOf, conversation.forkOf.messageId)}
            >
              {m.conversation_original()}
              <ExternalLink className="size-4" aria-hidden />
            </a>
          )}
        </div>
      </header>
      <div ref={status} className="grid scroll-mt-24 gap-2 empty:hidden">
        {pending && (
          <p role="status" className={help}>
            {pending === 'withdraw'
              ? m.knowledge_publication_withdraw_pending()
              : pending === 'publish'
                ? m.studio_article_sending()
                : pending === 'create' || pending === 'update'
                  ? m.studio_workspace_saving()
                  : m.candidate_loading()}
          </p>
        )}
        {warning && <p role="status">{m.conversation_warning()}</p>}
        {notice && <p role="status">{notice}</p>}
        {error && (
          <div className={row}>
            <p role="alert">{failure(error)}</p>
            {saved &&
              (stale ||
                (retry && 'id' in retry.action && retry.action.id === saved.id && retry.action.kind !== 'discard')) && (
                <CurrentDraft
                  accountId={viewer.accountId}
                  id={saved.id}
                  retire={(reason) => {
                    setRetry(undefined);
                    report(reason);
                  }}
                  replace={
                    stale && !dirty && !branch && turn === null && mode === 'edit'
                      ? (fresh) => {
                          setSaved(fresh);
                          change(fresh.conversation);
                          setExcerpt(undefined);
                          reset();
                          announce(m.conversation_stale());
                        }
                      : undefined
                  }
                />
              )}
            {retry && (
              <Button type="button" disabled={busy} onClick={() => void run(retry)}>
                {m.studio_workspace_retry()}
              </Button>
            )}
            {retry && 'conversation' in retry.action && (
              <ExportConversation privateCopy conversation={retry.action.conversation} />
            )}
            {saved && stale && mode === 'edit' && (
              <>
                {dirty && (
                  <>
                    <p className={help}>{m.conversation_workspace_recover()}</p>
                    <Button type="button" disabled={!ready || locked} onClick={() => save(true)}>
                      {m.conversation_workspace_save_copy()}
                    </Button>
                    <ExportConversation privateCopy conversation={conversation} />
                  </>
                )}
                <a className={textLink} href={studioHref(locale, saved.id)}>
                  {m.studio_workspace_reload()}
                </a>
              </>
            )}
          </div>
        )}
      </div>
      <fieldset disabled={locked} aria-busy={busy} className="grid min-w-0 gap-5">
        {mode === 'edit' && (
          <>
            {turn === null && !!conversation.messages.length && (
              <>
                <div className={row}>
                  {dirty && !stale && (
                    <Button type="button" disabled={locked || !ready} onClick={() => save()}>
                      {m.conversation_save()}
                    </Button>
                  )}
                  <Button
                    type="button"
                    disabled={!canReview}
                    variant={saved && !dirty ? 'default' : 'outline'}
                    onClick={() => review()}
                  >
                    {saved || textOnly ? m.conversation_txt_choose() : m.conversation_prepare()}
                  </Button>
                  {!stale && !branch && (
                    <Menu
                      title={m.report_more()}
                      trigger={
                        <Button type="button" variant="ghost" disabled={locked}>
                          {m.report_more()}
                        </Button>
                      }
                      content={(close) => (
                        <fieldset disabled={locked}>
                          <div className={row}>
                            <ExportConversation privateCopy conversation={conversation} />
                            {saved && !published && (
                              <Button
                                type="button"
                                disabled={locked || dirty}
                                variant="ghost"
                                onClick={() => {
                                  close();
                                  reset();
                                  setMode('discard');
                                }}
                              >
                                {m.conversation_discard()}
                              </Button>
                            )}
                          </div>
                        </fieldset>
                      )}
                    />
                  )}
                </div>
                {published && !stale && !branch && (
                  <div className={row + ' border-y py-2'}>
                    <a className={textLink} href={published} target="_blank" rel="noopener noreferrer">
                      <BookOpen className="size-4" aria-hidden />
                      {m.conversation_open()}
                      <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                    <CopyLink key={published} href={published} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={locked || dirty}
                      onClick={() => {
                        reset();
                        setMode('withdraw');
                      }}
                    >
                      {m.knowledge_publication_withdraw_review()}
                    </Button>
                    {dirty && <p className={help}>{m.studio_book_draft_effect()}</p>}
                  </div>
                )}
              </>
            )}
            <DraftEditor
              branch={branch}
              initialFocus={excerpt?.[0]}
              landing={draft?.conversation === conversation ? landing : undefined}
              imported={initial === conversation ? imported : undefined}
              review={canReview ? review : undefined}
              setBranch={setBranch}
              conversation={conversation}
              turn={turn}
              setTurn={setTurn}
              change={(next) => {
                change(next);
                announce('');
              }}
              disabled={locked}
            />
          </>
        )}
        {mode === 'publication' && (
          <Publication
            initialSelection={excerpt ?? (branch ? branchIds(conversation.messages, branch) : undefined)}
            source={
              saved && !textOnly
                ? { draft: saved, preview, clear: () => setPreview(undefined) }
                : { local: conversation, textOnly }
            }
            disabled={locked}
            send={send}
            cancel={stale ? resetPreview : reset}
          />
        )}
        {(mode === 'withdraw' || mode === 'discard') && saved && (
          <>
            {mode === 'withdraw' && published && (
              <a className={textLink} target="_blank" rel="noopener noreferrer" href={published}>
                {m.conversation_open()}
                <ExternalLink className="size-4" aria-hidden />
              </a>
            )}
            <p className={help}>
              {mode === 'withdraw' ? m.conversation_withdraw_help() : m.conversation_discard_help()}
            </p>
            <div className={row}>
              <Button
                type="button"
                variant="destructive"
                disabled={locked}
                onClick={() =>
                  send(
                    mode === 'withdraw' && saved.publicationId
                      ? { kind: 'withdraw', id: saved.id, expectedPublicationId: saved.publicationId }
                      : { kind: 'discard', id: saved.id, expectedRevisionId: saved.revisionId },
                  )
                }
              >
                {mode === 'withdraw' ? m.knowledge_publication_confirm_withdraw() : m.conversation_discard()}
              </Button>
              <Button type="button" variant="outline" disabled={locked} onClick={reset}>
                {m.action_cancel()}
              </Button>
            </div>
          </>
        )}
      </fieldset>
    </LocalConversation>
  );
}

export function Fork({
  viewer,
  source,
  messageId,
}: {
  viewer: Viewer;
  source: PublishedConversation;
  messageId: string;
}) {
  const [initial] = useState(() => {
    try {
      return forkConversation(source, messageId);
    } catch {
      return null;
    }
  });
  return initial ? <Workspace viewer={viewer} initial={initial} /> : <p role="alert">{m.conversation_missing()}</p>;
}
export function Studio({ viewer, draft, landing, blank, withdrawn, showWithdrawal = false }: StudioProps) {
  const [input, setInput] = useState<{ initial: Conversation; warning: boolean; imported: ArchiveFocus | undefined }>();
  if (draft)
    return (
      <Workspace
        viewer={viewer}
        draft={draft}
        landing={landing}
        showWithdrawal={showWithdrawal}
        {...(withdrawn && { withdrawn })}
      />
    );
  if (blank)
    return (
      <Workspace
        viewer={viewer}
        initial={{ version: 'rezics-conversation-v1', title: '', participants: [], messages: [] }}
      />
    );
  if (input) return <Workspace viewer={viewer} {...input} />;
  return (
    <>
      <PageHeading>{m.conversation_import()}</PageHeading>
      <ImportForm start={(initial, warning, imported) => setInput({ initial, warning, imported })} />
    </>
  );
}

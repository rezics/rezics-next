import {
  parseConversation,
  forkConversation,
  type Conversation,
  type ConversationDraft,
  type PublishedConversation,
} from '@rezics/document/conversation';
import { useLoadingFeedback } from '@rezics/ui/loading-feedback';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import { sendConversation, type Command, type Failure, type Preview, type Viewer } from './actions';
import { readingHref, studioHref } from './addresses';
import { failure, help, row, textLink } from './common';
import { DraftEditor, ImportForm } from './editor';
import { Publication } from './publication';

type StudioProps = { viewer: Viewer; draft?: ConversationDraft; initial?: Conversation; warning?: boolean };
type Intent = { action: Command; key: string };
type Mode = 'edit' | 'publication' | 'withdraw' | 'discard';

function Workspace({ viewer, draft, initial, warning }: StudioProps) {
  const locale = getLocale();
  const [saved, setSaved] = useState(draft);
  const [conversation, change] = useState(() => draft?.conversation ?? initial!);
  const [mode, setMode] = useState<Mode>('edit');
  const [turn, setTurn] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview>();
  const [error, report] = useState<Failure>();
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Intent>();
  const [notice, announce] = useState('');
  const operation = useRef<AbortController | null>(null);
  const status = useRef<HTMLDivElement>(null);
  const locked = busy || !!retry;
  const dirty = conversation !== saved?.conversation || turn !== null;
  const departure = useAuthoringDeparture(dirty || locked, locked, saved?.revisionId ?? 'new');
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
  function send(action: Command) {
    if (!locked) void run({ action, key: crypto.randomUUID() });
  }
  async function run(intent: Intent) {
    if (operation.current) return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    report(undefined);
    announce('');
    const result = await sendConversation(viewer, intent.key, intent.action, controller.signal);
    if (controller.signal.aborted) return;
    operation.current = null;
    setBusy(false);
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
      window.location.replace(studioHref(locale));
      return;
    }
    if (intent.action.kind === 'withdraw') {
      // Withdrawal fences previews even if a different device changed the private head.
      // Read that head before allowing further edits under the returned revision.
      departure.release();
      window.location.replace(studioHref(locale, value.id));
      return;
    }
    reset();
    if ('conversation' in value) {
      setSaved(value);
      change(value.conversation);
      announce(m.conversation_saved());
      if (!draft) {
        departure.release();
        window.location.replace(studioHref(locale, value.id));
      }
    } else if (saved) {
      setSaved({ ...saved, ...value });
      announce(m.conversation_published());
    }
  }
  function resetPreview() {
    setMode('edit');
    setPreview(undefined);
  }
  function save() {
    try {
      parseConversation(conversation);
      send(
        saved
          ? { kind: 'update', id: saved.id, expectedRevisionId: saved.revisionId, conversation }
          : { kind: 'create', conversation },
      );
    } catch {
      report('invalid');
    }
  }
  if (error === 'missing' || error === 'denied') return <p role="alert">{failure(error)}</p>;
  return (
    <>
      <div ref={status} className="grid scroll-mt-24 gap-2 empty:hidden">
        {warning && <p role="status">{m.conversation_warning()}</p>}
        {notice && <p role="status">{notice}</p>}
        {error && (
          <div className={row}>
            <p role="alert">{failure(error)}</p>
            {retry && (
              <Button type="button" disabled={busy} onClick={() => void run(retry)}>
                {m.author_erasure_retry()}
              </Button>
            )}
            {saved && error === 'stale' && (
              <a className={textLink} href={studioHref(locale, saved.id)}>
                {m.knowledge_retry()}
              </a>
            )}
          </div>
        )}
      </div>
      <fieldset disabled={locked} aria-busy={busy} className="grid min-w-0 gap-5">
        {mode === 'edit' && (
          <>
            {turn === null && (
              <div className={row}>
                <Button
                  type="button"
                  disabled={locked || !dirty || !conversation.messages.length || !conversation.title.trim()}
                  onClick={save}
                >
                  {m.conversation_save()}
                </Button>
                {!saved && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={locked || !conversation.messages.length || !conversation.title.trim()}
                    onClick={() => {
                      reset();
                      setMode('publication');
                    }}
                  >
                    {m.conversation_prepare()}
                  </Button>
                )}
                {saved && (
                  <>
                    <Button
                      type="button"
                      disabled={locked || dirty}
                      variant="outline"
                      onClick={() => {
                        reset();
                        setMode('publication');
                      }}
                    >
                      {m.conversation_select()}
                    </Button>
                    {saved.publicId && saved.publicationId && (
                      <a
                        href={readingHref(locale, { id: saved.publicId, revisionId: saved.publicationId })}
                        className={textLink}
                      >
                        {m.conversation_open()}
                      </a>
                    )}
                    <Button
                      type="button"
                      disabled={locked || dirty}
                      variant="ghost"
                      onClick={() => {
                        reset();
                        setMode(saved.publicationId ? 'withdraw' : 'discard');
                      }}
                    >
                      {saved.publicationId ? m.knowledge_publication_withdraw_review() : m.conversation_discard()}
                    </Button>
                  </>
                )}
              </div>
            )}
            <DraftEditor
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
            source={saved ? { draft: saved, preview, clear: () => setPreview(undefined) } : { local: conversation }}
            disabled={locked}
            send={send}
            cancel={reset}
          />
        )}
        {(mode === 'withdraw' || mode === 'discard') && saved && (
          <>
            <h2 className="text-xl font-semibold">{conversation.title}</h2>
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
    </>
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
export function Studio({ viewer, draft }: StudioProps) {
  const [input, setInput] = useState<{ initial: Conversation; warning: boolean }>();
  if (draft) return <Workspace viewer={viewer} draft={draft} />;
  if (input) return <Workspace viewer={viewer} {...input} />;
  return <ImportForm start={(initial, warning) => setInput({ initial, warning })} />;
}

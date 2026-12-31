import { canonicalLanguageKey } from '@rezics/definitions/language';
import { fromPlainText, hasDocumentContent } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useRef, useState } from 'react';
import { PreferredRichTextEditor } from '../editor/preferred-rich-text-editor';
import { languageName } from '../subject/language';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { AuthoringDepartureBoundary, useAuthoringDeparture } from './authoring-departure';
import { editorLabels } from '../editor/labels';
import { refusalText } from './composer';
import { postLanguageCopy } from './post-language-copy';
import type { LanguagePost, TranslationWriter } from './post-languages';
import type { RevisePostInput } from './post-writes';

type Props = {
  post: LanguagePost;
  author: TranslationWriter;
  initial?: LanguagePost['translation'];
  close: () => void;
};
export default function PostLanguageEditor(props: Props) {
  return (
    <AuthoringDepartureBoundary>
      <TranslationDraft {...props} />
    </AuthoringDepartureBoundary>
  );
}
function TranslationDraft({ post, author, initial, close }: Props) {
  const copy = postLanguageCopy[getLocale()];
  const declared = post.translations?.sourceLanguage ?? canonicalLanguageKey(post.body.doc.attrs?.lang);
  const [source, setSource] = useState(declared ?? '');
  const [target, setTarget] = useState(initial?.language ?? '');
  const [body, setBody] = useState(() => initial?.body ?? fromPlainText(''));
  const [title, setTitle] = useState(initial?.title ?? '');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [snapshot, setSnapshot] = useState<'ready' | 'pending' | 'invalid'>('ready');
  const [retry, setRetry] = useState<RevisePostInput>();
  const [dirty, setDirty] = useState(false);
  const [conflict, setConflict] = useState(false);
  const inFlight = useRef(false);
  const locked = pending || !!retry;
  const language = canonicalLanguageKey(target.trim());
  const sourceLanguage = canonicalLanguageKey(source.trim());
  const duplicate = !initial && post.translations?.choices.some((choice) => choice.language === language);
  const valid =
    snapshot === 'ready' &&
    language &&
    sourceLanguage &&
    language !== sourceLanguage &&
    !duplicate &&
    hasDocumentContent(body);
  const departure = useAuthoringDeparture(
    dirty || locked || snapshot !== 'ready',
    locked,
    JSON.stringify([dirty, locked, snapshot]),
    close,
  );

  async function publish() {
    if (!valid || !language || !sourceLanguage || inFlight.current || conflict || !author.current()) return;
    const command = retry ?? {
      postId: post.id,
      revisionId: post.revisionId,
      idempotencyKey: crypto.randomUUID(),
      body,
      translation: { sourceLanguage, language, ...(title.trim() ? { title: title.trim() } : {}) },
    };
    inFlight.current = true;
    setPending(true);
    setError('');
    try {
      const result = await author.write(command);
      if (!author.current()) return;
      if (result.ok) {
        departure.release();
        author.committed(result.post, language);
        return;
      }
      if (result.reason === 'stale') {
        setConflict(true);
        setRetry(undefined);
        setError(m.thread_edit_stale());
        return;
      }
      if (result.reason === 'unavailable') throw new Error('Unconfirmed translation');
      setRetry(undefined);
      setError(refusalText(result));
    } catch {
      if (author.current()) {
        setError(m.thread_edit_unavailable());
        setRetry(command);
      }
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }
  return (
    <section className="my-4 min-w-0 space-y-3 border-y py-4" aria-busy={pending}>
      <h3 className="font-semibold">{initial ? copy.edit : copy.add}</h3>
      {initial ? (
        <>
          <p className="text-sm text-muted-foreground">
            {languageName(source, getLocale()) ?? source} → {languageName(target, getLocale()) ?? target}
          </p>
          {initial.sourceRevisionId !== post.translations?.sourceRevisionId && (
            <p className="text-sm">{copy.changed}</p>
          )}
        </>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">
            {copy.source}
            <Input
              autoFocus={!declared}
              disabled={locked || !!declared}
              value={source}
              maxLength={63}
              placeholder="en"
              onChange={(e) => {
                setSource(e.target.value);
                setDirty(true);
              }}
            />
          </label>
          <label className="space-y-1 text-sm">
            {copy.target}
            <Input
              autoFocus={!!declared}
              disabled={locked}
              value={target}
              maxLength={63}
              placeholder="fr"
              onChange={(e) => {
                setTarget(e.target.value);
                setDirty(true);
              }}
            />
          </label>
        </div>
      )}
      {!initial && (
        <p className="text-sm text-muted-foreground">
          {duplicate
            ? copy.match
            : sourceLanguage && sourceLanguage === language
              ? copy.same
              : m.authored_language_hint()}
        </p>
      )}
      {author.opening && (
        <label className="block space-y-1 text-sm">
          {m.thread_title_label()}
          <Input
            disabled={locked}
            dir="auto"
            className="focus-visible:border-input focus-visible:ring-0"
            value={title}
            maxLength={1024}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
          />
        </label>
      )}
      <PreferredRichTextEditor
        autoFocus={!!initial}
        compact
        value={body}
        label={copy.edit}
        labels={editorLabels()}
        {...(language ? { lang: language } : {})}
        disabled={locked}
        onSnapshotPending={() => setSnapshot('pending')}
        onSnapshotError={() => setSnapshot('invalid')}
        onChange={(value) => {
          setSnapshot('ready');
          setDirty(true);
          setBody(value);
        }}
      />
      <p className="text-sm text-muted-foreground">
        {m.thread_history_licence()} · {post.licence}
      </p>
      {snapshot === 'invalid' && <p role="alert">{m.thread_edit_invalid()}</p>}
      {error && (
        <p role="alert" className="text-sm">
          {error}
        </p>
      )}
      {conflict && (
        <a className="ui-touch-target underline" href={author.currentHref} target="_blank" rel="noopener noreferrer">
          {m.thread_edit_review_current()}
        </a>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!valid || pending || conflict} onClick={() => void publish()}>
          {retry ? m.thread_watch_retry_exact() : copy.publish}
        </Button>
        <Button variant="ghost" disabled={pending} onClick={() => departure.requestDiscard(close)}>
          {m.thread_delete_cancel()}
        </Button>
      </div>
    </section>
  );
}

import { useQueryClient } from '@tanstack/react-query';
import { canonicalLanguageKey, MAX_LANGUAGE_PREFERENCES } from '@rezics/definitions/language';
import { Button } from '@rezics/ui/shadcn/button';
import { Languages } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { languageName } from '../subject/language';
import type { EditFailure, RevisedPost } from './actions';
import type { RevisePostInput } from './post-writes';
import type { ExactRevision, ExactRevisionIdentity, ExactRevisionState } from './exact-revision';
import { exactRevisionHref } from './exact-revision-href';
import { historicalReaderSource } from './historical-reader-provenance';
import { postLanguageCopy } from './post-language-copy';
import { PostReadingBody, ReadingToolsLayout, type RenderReadingTools } from './reading-body';

const Editor = lazy(() => import('./post-language-editor'));
type Pin = NonNullable<ExactRevision['translations']>['choices'][number];
export type LanguagePost = Pick<
  ExactRevision,
  'id' | 'revisionId' | 'authorId' | 'body' | 'licence' | 'translations' | 'translation'
>;
type Ready = Extract<ExactRevisionState, { state: 'ready' }>;
export type TranslationWriter = {
  current: () => boolean;
  currentHref: string;
  onEditing?: (active: boolean) => void;
  opening: boolean;
  write: (command: RevisePostInput) => Promise<{ ok: true; post: RevisedPost } | EditFailure>;
  committed: (post: RevisedPost, language: string) => void;
};
type Props = {
  post: LanguagePost;
  children: ReactNode;
  locale?: string;
  isCurrent?: (() => boolean) | undefined;
  author?: TranslationWriter | undefined;
  renderTools?: RenderReadingTools | undefined;
  exact?: boolean;
  onCitation?: ((href: string) => void) | undefined;
  admitted?: Ready;
  read?: (identity: ExactRevisionIdentity, signal: AbortSignal) => Promise<ExactRevisionState>;
};

export function preferredTranslation(post: LanguagePost, preferred: readonly string[]) {
  const languages = post.translations;
  if (!languages) return null;
  for (const value of preferred.slice(0, MAX_LANGUAGE_PREFERENCES)) {
    const language = canonicalLanguageKey(value);
    if (language === languages.sourceLanguage) return null;
    const pin = languages.choices.find(
      (row) => row.language === language && row.sourceRevisionId === languages.sourceRevisionId,
    );
    if (pin) return pin;
  }
  return null;
}

// Remember only the exact text chosen in this history entry. A return still has
// to pass the ordinary Post and exact-revision reads under today's session.
export function rememberTranslation(postId: string, choice: Pin | null) {
  try {
    const state = window.history.state;
    const saved = choice && {
      language: choice.language,
      revisionId: choice.revisionId,
      sourceRevisionId: choice.sourceRevisionId,
    };
    window.history.replaceState({ ...state, postLanguages: { ...state?.postLanguages, [postId]: saved } }, '');
  } catch {
    // Sandboxed readers can still switch within this visit.
  }
}

function initialChoice(post: LanguagePost, exact: boolean): Pin | null {
  if (exact)
    return location.hash === '#translation'
      ? (post.translations?.choices.find((row) => row.revisionId === post.revisionId) ?? null)
      : null;
  const saved = history.state?.postLanguages?.[post.id];
  if (saved === null) return null;
  if (
    saved &&
    typeof saved.language === 'string' &&
    typeof saved.revisionId === 'string' &&
    typeof saved.sourceRevisionId === 'string' &&
    canonicalLanguageKey(saved.language) === saved.language &&
    post.translations?.choices.some((pin) => pin.language === saved.language)
  )
    return { language: saved.language, revisionId: saved.revisionId, sourceRevisionId: saved.sourceRevisionId };
  return preferredTranslation(post, navigator.languages);
}

function OriginalOnly({ children, post, locale = getLocale(), onCitation }: Props) {
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const restore = () => {
      const requested = location.hash === '#translation';
      setMissing(requested);
      onCitation?.(
        exactRevisionHref({ postId: post.id, revisionId: post.revisionId }, locale) + (requested ? '#translation' : ''),
      );
    };
    restore();
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, [post.id, post.revisionId, locale, onCitation]);
  return missing ? <p role="alert">{m.exact_revision_unavailable()}</p> : children;
}

export function PostLanguages(props: Props) {
  if (!props.post.translations && !props.author) {
    const body = props.onCitation ? <OriginalOnly {...props} /> : props.children;
    return props.renderTools ? (
      <ReadingToolsLayout.Provider value={props.renderTools}>{body}</ReadingToolsLayout.Provider>
    ) : (
      body
    );
  }
  return <Visit key={props.post.id + props.post.revisionId} {...props} />;
}

function Visit({
  post,
  admitted,
  onCitation,
  children,
  locale = getLocale(),
  author,
  read,
  exact = false,
  renderTools,
  isCurrent,
}: Props) {
  const client = useQueryClient();
  const source = historicalReaderSource(client);
  const generation = useSyncExternalStore(source.subscribe, source.revision, source.revision);
  const [automatic, setAutomatic] = useState(false);
  const [pin, setPin] = useState<Pin | null>(null);
  const [missing, setMissing] = useState(false);
  const [result, setResult] = useState<{ pin: Pin; generation: number; page: Ready | null }>();
  const [attempt, retry] = useState(0);
  const [editing, setEditing] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = useRef(isCurrent);
  current.current = isCurrent;
  const languages = post.translations;
  const copy = postLanguageCopy[getLocale()];
  useEffect(() => {
    const restore = () => {
      const choice = initialChoice(post, exact);
      setAutomatic(!exact && history.state?.postLanguages?.[post.id] === undefined);
      setMissing(exact && location.hash === '#translation' && !choice);
      setPin(choice);
    };
    restore();
    if (!exact) return;
    window.addEventListener('hashchange', restore);
    return () => window.removeEventListener('hashchange', restore);
  }, [post.id, post.revisionId, exact]);

  useEffect(() => {
    if (!pin) return;
    const abort = new AbortController();
    const identity = { postId: post.id, revisionId: pin.revisionId };
    async function load(): Promise<ExactRevisionState> {
      if (admitted?.revision.translation && admitted.revision.revisionId === identity.revisionId) return admitted;
      if (read) return read(identity, abort.signal);
      const [{ readExactRevisionVisit }, { readExactRevision }] = await Promise.all([
        import('./exact-revision-caller'),
        import('./exact-revision-read'),
      ]);
      const credentialMode = source.read().state === 'signed-in' ? 'session' : 'anonymous';
      const visit = await readExactRevisionVisit(client, identity, locale, credentialMode, (binding) =>
        readExactRevision({ data: { ...identity, locale, credentialMode, binding }, signal: abort.signal }),
      );
      return visit.page;
    }
    const finish = (page?: ExactRevisionState) => {
      if (abort.signal.aborted || current.current?.() === false || source.revision() !== generation) return;
      const ready =
        page?.state === 'ready' &&
        page.revision.id === post.id &&
        page.revision.revisionId === pin.revisionId &&
        page.revision.authorId === post.authorId &&
        page.revision.visibility === 'published' &&
        page.revision.translation?.revisionId === pin.revisionId &&
        page.revision.translation.language === pin.language &&
        page.revision.translation.sourceRevisionId === pin.sourceRevisionId;
      if (!ready && automatic) {
        // An automatic preference must not hide a readable original.
        setPin(null);
      } else setResult({ pin, generation, page: ready ? page : null });
    };
    void load().then(finish, () => finish());
    return () => abort.abort();
  }, [client, source, generation, post.id, post.authorId, pin, attempt, read, locale, automatic, admitted]);

  function select(next: Pin | null) {
    if (current.current?.() === false || editing || (next === pin && !missing)) return;
    setAutomatic(false);
    setResult(undefined);
    setMissing(false);
    setPin(next);
    if (!exact) rememberTranslation(post.id, next);
  }
  const page = result && result.pin === pin && result.generation === generation ? result.page : undefined;
  const translated = page?.revision.translation;
  const citationHref =
    exactRevisionHref({ postId: post.id, revisionId: pin?.revisionId ?? post.revisionId }, locale) +
    (pin || missing ? '#translation' : '');
  useEffect(() => {
    onCitation?.(citationHref);
  }, [citationHref, onCitation]);
  const stale = pin && pin.sourceRevisionId !== languages?.sourceRevisionId;
  const choiceList = languages?.choices ?? [];
  const choices =
    pin && !choiceList.some((row) => row.revisionId === pin.revisionId) ? [pin, ...choiceList] : choiceList;
  const availableAuthor =
    author && (!pin || (translated && choiceList.some((row) => row.revisionId === pin.revisionId)))
      ? author
      : undefined;
  const showControls = choices.length > 0 || !!availableAuthor || missing;
  const name = (tag: string) => languageName(tag, locale) ?? tag;
  const controls = showControls && !editing && (
    <div className="mb-2 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {languages && (
        <label className="inline-flex min-h-10 min-w-0 max-w-full items-center gap-1.5">
          <Languages className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <select
            aria-label={m.authored_language()}
            className="min-h-10 min-w-0 max-w-full cursor-pointer rounded-md bg-background py-1 font-medium focus-visible:outline-2 focus-visible:outline-ring"
            value={pin?.revisionId ?? ''}
            onChange={(e) => select(choices.find((row) => row.revisionId === e.target.value) ?? null)}
          >
            <option value="">
              {copy.original} · {name(languages.sourceLanguage)}
            </option>
            {choices.map((row) => (
              <option key={row.revisionId} value={row.revisionId}>
                {name(row.language)}
                {row.sourceRevisionId !== languages.sourceRevisionId || !choiceList.includes(row)
                  ? ' · ' + copy.earlier
                  : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {(pin || missing) && (
        <Button variant="ghost" size="sm" className="ui-control" onClick={() => select(null)}>
          {copy.original}
        </Button>
      )}
      {translated && (
        <a className="ui-touch-target inline-flex items-center underline underline-offset-4" href={citationHref}>
          {copy.cite}
        </a>
      )}
      {availableAuthor && (
        <Button
          ref={trigger}
          variant="ghost"
          size="sm"
          className="ui-control"
          onClick={() => {
            author?.onEditing?.(true);
            setEditing(true);
          }}
        >
          {translated ? copy.edit : copy.add}
        </Button>
      )}
    </div>
  );
  const translationLicence = page && translated && page.revision.licence !== post.licence && (
    <p>
      {m.thread_history_licence()} · {page.revision.licence}
    </p>
  );
  const layout =
    renderTools &&
    ((tools: ReactNode) =>
      renderTools(
        <>
          {controls}
          {translationLicence}
          {tools}
        </>,
      ));
  return (
    <ReadingToolsLayout.Provider value={layout}>
      {(!layout || missing || (pin && !translated)) && controls}
      {missing ? (
        <p role="alert">{m.exact_revision_unavailable()}</p>
      ) : pin && !editing ? (
        <>
          {stale && (
            <p role="status" className="mb-2 text-sm font-medium">
              {copy.changed}
            </p>
          )}
          {page && translated ? (
            <>
              {translated.title && (
                <h3 className="mb-3 text-xl font-semibold" lang={translated.language} dir="auto">
                  {translated.title}
                </h3>
              )}
              {!layout && translationLicence}
              <PostReadingBody
                key={pin.revisionId}
                onFollowReference={() => {
                  if (!exact) rememberTranslation(post.id, pin);
                }}
                document={translated.body}
                documentLanguage={pin.language}
                translationRevisionId={pin.revisionId}
                locale={locale}
                mentions={page.mentions}
                readerIdentity={page}
                wideVisitKey={'translation:' + post.id + ':' + pin.revisionId}
                isReaderCurrent={() => source.revision() === generation && current.current?.() !== false}
              />
            </>
          ) : page === null ? (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
              {m.exact_revision_unavailable()}
              <Button
                variant="outline"
                onClick={() => {
                  setResult(undefined);
                  retry((n) => n + 1);
                }}
              >
                {m.exact_revision_retry()}
              </Button>
            </div>
          ) : (
            <p role="status">{m.exact_revision_loading()}</p>
          )}
        </>
      ) : (
        children
      )}
      {editing && availableAuthor && (
        <Suspense fallback={<p role="status">{m.exact_revision_loading()}</p>}>
          <Editor
            author={availableAuthor}
            post={post}
            initial={translated}
            close={() => {
              author?.onEditing?.(false);
              setEditing(false);
              requestAnimationFrame(() => trigger.current?.focus());
            }}
          />
        </Suspense>
      )}
    </ReadingToolsLayout.Provider>
  );
}

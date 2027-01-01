import { languageName } from '../../subject/language';
import { ReadingToolView } from './reading-tools';
import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, Languages } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { cursorPageNavigation, firstCursorPage, nextCursorPage, type CursorPage } from '../../search/visited-pages';
import { bookPreferredLanguages, type BookLanguageSource } from './languages';
import { ContentsProgress } from './contents-progress';
import { createBookLanguageVisit } from './language-state';
import type { BookChapterAddress, BookChapterPage } from './source';

const control = 'ui-control-sm text-start';

export function BookLanguageControls({
  source,
  page,
  current,
  navigate,
  locale,
}: {
  source: BookLanguageSource;
  page: BookChapterPage;
  current: () => boolean;
  navigate: (address: BookChapterAddress, keyboard: boolean) => void;
  locale: string;
}) {
  const visit = useMemo(
    () => createBookLanguageVisit(source, page.address, current, navigate),
    [source, page, current, navigate],
  );
  const state = useSyncExternalStore(visit.subscribe, visit.getSnapshot, visit.getSnapshot);
  const options = { locale: locale as never };
  const preference = page.address.languagePreference;
  const selectedLanguage = preference?.language;
  // A pinned body can differ from the next chapter's preference even when both are readable.
  const firstChoice = selectedLanguage ?? preference?.preferredLanguages[0];
  const differentChoice = firstChoice && firstChoice !== page.language ? firstChoice : null;
  const name = (code: string) => languageName(code, locale) ?? code;
  const reading = m.book_reader_language_served(
    { language: page.language ? name(page.language) : m.book_reader_language_unknown({}, options) },
    options,
  );
  const preferred = () =>
    preference?.preferredLanguages ??
    bookPreferredLanguages(typeof navigator === 'undefined' ? [] : navigator.languages);
  const busy = state.state === 'loading' || state.state === 'selecting';
  const [opened, setOpened] = useState(false);
  const [attempt, setAttempt] = useState<{ visit: typeof visit; pages: CursorPage[]; scanning?: string }>();
  const pages = attempt?.visit === visit ? attempt.pages : firstCursorPage();
  const region = useRef<HTMLDivElement>(null);
  const focus = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    focus.current = null;
    setAttempt(undefined);
    return visit.connect();
  }, [visit]);
  const load = (target: CursorPage[], trigger: HTMLButtonElement, keyboard: boolean) => {
    if (!current() || busy || state.state === 'retired') return;
    focus.current = keyboard && trigger.ownerDocument.activeElement === trigger ? trigger : null;
    setAttempt({ visit, pages: target });
    void visit.load(target.at(-1)?.cursor ?? null);
  };
  const sparse = state.state === 'ready' && !state.selectionFailed && !state.choices.length ? state.nextCursor : null;
  const navigation = cursorPageNavigation(pages, sparse ? null : state.nextCursor, load);
  const target = sparse ? nextCursorPage(pages, sparse)?.at(-1) : null;
  const stalled = !!sparse && !target;
  const scanning = target ? sparse : state.state === 'loading' && attempt?.visit === visit ? attempt.scanning : null;
  useLayoutEffect(() => {
    const owner = focus.current;
    if (!owner) return;
    const clear = () => {
      focus.current = null;
    };
    const document = owner.ownerDocument;
    if (state.state === 'loading' || scanning) {
      document.addEventListener('pointerdown', clear, true);
      document.addEventListener('focusin', clear, true);
      window.addEventListener('blur', clear);
      return () => {
        document.removeEventListener('pointerdown', clear, true);
        document.removeEventListener('focusin', clear, true);
        window.removeEventListener('blur', clear);
      };
    }
    clear();
    if (attempt?.visit !== visit || !current() || !region.current?.closest('details')?.open) return;
    if (document.activeElement !== owner && document.activeElement !== document.body) return;
    const first = region.current.querySelector<HTMLButtonElement>('li button, [data-language-retry]');
    const next = region.current.querySelector<HTMLButtonElement>('[data-page-direction="next"]');
    (first ?? next ?? region.current.querySelector<HTMLElement>('[aria-current="page"]'))?.focus();
  }, [attempt, current, state, visit, scanning]);
  const pager = (footer = false) => (
    <VisitedPageNavigation
      {...navigation}
      locale={locale}
      section={m.book_reader_language_heading({}, options)}
      footer={footer}
      trail={
        state.state === 'ready'
          ? navigation.trail
          : { page: null, prior: navigation.trail.prior.filter((cursor) => cursor !== undefined) }
      }
    />
  );
  return (
    <ReadingToolView
      label={m.book_reader_language_heading({}, options)}
      icon={Languages}
      locale={locale}
      hint={
        page.language ? (
          <bdi className="max-w-[45%] truncate font-normal text-muted-foreground" title={reading}>
            {name(page.language)}
          </bdi>
        ) : null
      }
      key={JSON.stringify(page.address)}
      data-slot="book-language-controls"
      data-reading-pending={state.state === 'selecting'}
      onToggle={(event) => {
        setOpened(event.currentTarget.open);
        if (!event.currentTarget.open) focus.current = null;
        if (event.currentTarget.open && state.state === 'idle') void visit.load(null);
      }}
    >
      <div ref={region} className="min-w-0 space-y-3 wrap-anywhere" aria-busy={busy}>
        <p className="font-medium">
          {reading}
          {differentChoice && <> · {m.arc_language_preferred({ language: name(differentChoice) }, options)}</>}
        </p>
        {differentChoice ? (
          <p className="text-sm text-muted-foreground">
            {m.arc_language_chapters({ language: name(differentChoice) }, options)}
          </p>
        ) : null}
        <Button
          size="sm"
          type="button"
          variant="outline"
          className={control}
          aria-pressed={selectedLanguage === null}
          disabled={state.state === 'selecting' || state.state === 'retired'}
          onClick={(event) =>
            void visit.choose({ language: null, preferredLanguages: preferred() }, event.detail === 0)
          }
        >
          {m.book_reader_language_automatic({}, options)}
          {selectedLanguage === null && <Check aria-hidden="true" />}
        </Button>
        {scanning ? (
          <ContentsProgress
            locale={locale}
            pending={busy || !opened}
            cursor={scanning}
            read={() => {
              if (!target || !current() || !region.current?.closest('details')?.open) return;
              // Keep the previous language page reachable. No selection or chapter read is implied.
              const page = navigation.trail.page;
              const replacement = page === null ? target : { ...target, page };
              setAttempt({ visit, pages: [...pages.slice(0, -1), replacement], scanning });
              void visit.load(scanning);
            }}
          />
        ) : state.state === 'loading' || state.state === 'selecting' ? (
          <p role="status">{m.book_reader_language_loading({}, options)}</p>
        ) : null}
        {state.state === 'unavailable' || stalled ? (
          <div className="space-y-2">
            <p role="status">{m.book_reader_language_unavailable({}, options)}</p>
            <Button
              size="sm"
              type="button"
              variant="outline"
              className={control}
              data-language-retry
              onClick={(event) => load(pages, event.currentTarget, event.detail === 0)}
            >
              {m.book_reader_language_retry({}, options)}
            </Button>
          </div>
        ) : null}
        {state.state === 'ready' && state.selectionFailed ? (
          <p role="status">{m.book_reader_language_unavailable({}, options)}</p>
        ) : null}
        {state.state === 'ready' && !state.nextCursor && state.choices.length === 0 ? (
          <p>{m.book_reader_language_empty({}, options)}</p>
        ) : null}
        {state.state === 'ready' && state.choices.length > 8 && pager()}
        {state.state === 'ready' && state.choices.length > 0 ? (
          <ul className="divide-y">
            {state.choices.map((choice) => (
              <li key={choice.language}>
                <Button
                  size="sm"
                  type="button"
                  variant="ghost"
                  className={`${control} w-full justify-start gap-3 aria-pressed:bg-muted`}
                  aria-pressed={selectedLanguage === choice.language}
                  onClick={(event) =>
                    void visit.choose(
                      { language: choice.language, preferredLanguages: preferred() },
                      event.detail === 0,
                    )
                  }
                >
                  <bdi>{name(choice.language)}</bdi>
                  <span lang={choice.language}>{choice.title}</span>
                  {selectedLanguage === choice.language && <Check aria-hidden="true" />}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {(state.state === 'ready' || state.state === 'unavailable') && pager(state.choices.length > 8)}
        <p className="text-sm text-muted-foreground">{m.book_reader_language_help({}, options)}</p>
      </div>
    </ReadingToolView>
  );
}

import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Check, ChevronDown, Languages } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { bookPreferredLanguages, type BookLanguageSource } from './languages';
import { createBookLanguageVisit } from './language-state';
import type { BookChapterAddress, BookChapterPage } from './source';

const control = 'h-auto min-h-11 max-w-full whitespace-normal text-start [overflow-wrap:anywhere] sm:min-h-8';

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
  useLayoutEffect(() => visit.connect(), [visit]);
  const options = { locale: locale as never };
  const preference = page.address.languagePreference;
  const selectedLanguage = preference?.language;
  // A pinned body can differ from the next chapter's preference even when both are readable.
  const firstChoice = selectedLanguage ?? preference?.preferredLanguages[0];
  const differentChoice = firstChoice && firstChoice !== page.language ? firstChoice : null;
  const reading = m.book_reader_language_served(
    { language: page.language ?? m.book_reader_language_unknown({}, options) },
    options,
  );
  const preferred = () =>
    preference?.preferredLanguages ??
    bookPreferredLanguages(typeof navigator === 'undefined' ? [] : navigator.languages);
  const busy = state.state === 'loading' || state.state === 'selecting';
  return (
    <details
      key={JSON.stringify(page.address)}
      data-slot="book-language-controls"
      className="group/languages min-w-0 open:basis-full open:pb-3"
      onToggle={(event) => {
        if (event.currentTarget.open && state.state === 'idle') void visit.load(null);
      }}
    >
      <NativeDisclosureSummary
        title={m.book_reader_language_heading({}, options)}
        className="flex min-h-11 w-fit min-w-11 max-w-full items-center gap-2 px-2 text-sm font-medium wrap-anywhere no-underline hover:bg-muted sm:min-h-8 sm:min-w-8"
      >
        <Languages aria-hidden="true" className="size-4 shrink-0" />
        <span className="book-tool-label">{m.book_reader_language_heading({}, options)}</span>
        {differentChoice ? (
          <span className="min-w-0 font-normal">
            {reading} · {m.arc_language_preferred({ language: differentChoice }, options)}
          </span>
        ) : (
          <bdi className="min-w-0 font-normal text-muted-foreground">
            {page.language ?? m.book_reader_language_unknown({}, options)}
          </bdi>
        )}
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 group-open/languages:rotate-180" />
      </NativeDisclosureSummary>
      <div className="min-w-0 space-y-3 border-t px-2 pt-3 wrap-anywhere" aria-busy={busy}>
        <p className="text-sm text-muted-foreground">
          {differentChoice ? m.arc_language_chapters({ language: differentChoice }, options) : reading}
        </p>
        <Button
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
        {state.state === 'loading' || state.state === 'selecting' ? (
          <p role="status">{m.book_reader_language_loading({}, options)}</p>
        ) : null}
        {state.state === 'unavailable' ? (
          <div className="space-y-2">
            <p role="status">{m.book_reader_language_unavailable({}, options)}</p>
            <Button type="button" variant="outline" className={control} onClick={() => void visit.load(state.cursor)}>
              {m.book_reader_language_retry({}, options)}
            </Button>
          </div>
        ) : null}
        {state.state === 'ready' && state.selectionFailed ? (
          <p role="status">{m.book_reader_language_unavailable({}, options)}</p>
        ) : null}
        {state.state === 'ready' && state.choices.length === 0 ? (
          <p>{m.book_reader_language_empty({}, options)}</p>
        ) : null}
        {state.state === 'ready' ? (
          <ul className="divide-y">
            {state.choices.map((choice) => (
              <li key={choice.language}>
                <Button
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
                  <bdi>{choice.language}</bdi>
                  <span lang={choice.language}>{choice.title}</span>
                  {selectedLanguage === choice.language && <Check aria-hidden="true" />}
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {state.state === 'ready' && state.nextCursor ? (
          <Button type="button" variant="outline" className={control} onClick={() => void visit.load(state.nextCursor)}>
            {m.book_reader_language_more({}, options)}
          </Button>
        ) : null}
        {state.cursor !== null && !busy ? (
          <Button type="button" variant="ghost" className={control} onClick={() => void visit.load(null)}>
            {m.book_reader_language_first({}, options)}
          </Button>
        ) : null}
        <p className="text-sm text-muted-foreground">{m.book_reader_language_help({}, options)}</p>
      </div>
    </details>
  );
}

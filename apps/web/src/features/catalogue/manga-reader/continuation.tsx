import { ChoiceField } from '@rezics/ui/choice-field';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { EpisodeComparison } from './episode-comparison';
import { ChapterPicker } from './chapter-picker';
import { ArrowUp, ArrowUpRight, Copy, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SaveReadingPlan, planCopy } from '../../../library/reading-plan';
import { useChapterViewer } from '../../../books/reader/catalogue-contents';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../../shell/origin';
import { subjectViewHref } from '../../../subject/subject-href';
import type { Related, Subject, PageLink } from '../../pages/shared';
import type { MangaReaderRow } from './model';

import { type Screen, holdersFor, screenWorks, type Book, type Picked, type Scope } from './continuation-choices';

function CopyPlan({ text, locale }: { text: string; locale: Locale }) {
  const [state, setState] = useState<'copied' | 'failed'>();
  const o = { locale };
  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setState('copied');
          } catch {
            setState('failed');
          }
        }}
      >
        <Copy aria-hidden />
        {m.manga_after_copy({}, o)}
      </Button>
      <div role="status">
        {state === 'copied' && m.work_names_copied({}, o)}
        {state === 'failed' && (
          <>
            <p>{m.following_reading_copy_failed({}, o)}</p>
            <textarea
              className="w-full rounded border p-2"
              rows={5}
              aria-label={m.manga_after_plan({}, o)}
              readOnly
              value={text}
              onFocus={(event) => event.currentTarget.select()}
            />
          </>
        )}
      </div>
    </div>
  );
}

function Planner({
  books,
  scope,
  viewer,
  generation,
  works,
  link: Link,
}: {
  works: Screen[];
  link: PageLink;
  books: Book[];
  scope: Scope;
  viewer: string | null;
  generation: number;
}) {
  const { locale } = scope;
  const o = { locale };
  const holderControl = useRef<HTMLButtonElement>(null);
  const [screen, setScreen] = useState('');
  const [required, requireLanguage] = useState('');
  const [watched, setWatched] = useState('');
  const [holder, setHolder] = useState(books[0]!.id);
  const [titles, setTitles] = useState(false);
  const [direct, setDirect] = useState<Picked>();
  const [earlier, setEarlier] = useState<Picked[]>([]);
  const book = books.find((item) => item.id === holder);
  const work = works.find((item) => item.id === screen);
  const params = new URLSearchParams({ context: scope.context });
  if (scope.realm) params.set('realm', scope.realm);
  const screenHref = work && subjectViewHref(work, locale, 'overview', params.toString());
  const picks = direct ? [...earlier, direct] : earlier;
  const firstOrigin = picks[0]?.origin;
  const sharedOrigin =
    firstOrigin && picks.every((item) => item.origin?.href === firstOrigin.href) ? firstOrigin : undefined;
  const comparison = (origin: NonNullable<Picked['origin']>) =>
    sharedOrigin ? origin.comparison : origin.caption + ' · ' + origin.comparison;
  const name = ({ book, caption }: Picked) => book.caption + ' · ' + caption;
  const line = (item: Picked) =>
    [
      name(item),
      new URL(item.href, browserPublicOrigin()).href,
      ...(item.origin ? [comparison(item.origin)] : []),
      ...(item.origin && !sharedOrigin ? [new URL(item.origin.href, browserPublicOrigin()).href] : []),
    ].join('\n');
  const text = direct
    ? [
        m.manga_after_plan({}, o),
        ...(sharedOrigin ? [sharedOrigin.caption, new URL(sharedOrigin.href, browserPublicOrigin()).href] : []),
        ...(!picks.some((item) => item.origin) && screenHref && work
          ? [work.caption, new URL(screenHref, browserPublicOrigin()).href]
          : []),
        watched.trim(),
        m.manga_map_limits({}, o),
        m.manga_after_jump({}, o),
        line(direct),
        ...(earlier.length ? [m.manga_after_gaps({}, o), ...earlier.map(line)] : []),
      ]
        .filter(Boolean)
        .join('\n')
    : '';
  function entry(item: Picked, index?: number) {
    const label = name(item);
    return (
      <div className="flex min-w-0 items-center gap-1">
        <a
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          className="ui-touch-target flex min-w-0 flex-1 items-center gap-2 py-1 text-primary"
        >
          <bdi>
            <span className="underline underline-offset-4">
              {label}
              {titles && item.row.label && <span lang={item.row.lang}> · {item.row.label}</span>}
            </span>
            {item.origin && <span className="mt-1 block text-xs text-muted-foreground">{comparison(item.origin)}</span>}
          </bdi>
          <ArrowUpRight className="size-4 shrink-0" aria-hidden />
          <span className="sr-only">{m.books_catalogue_new_tab({}, o)}</span>
        </a>
        {index !== undefined && index > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="ui-touch-target"
            aria-label={m.editor_preferences_move_up({}, o) + ' · ' + label}
            onClick={(event) => {
              if (index === 1) event.currentTarget.parentElement?.querySelector('a')?.focus();
              const next = [...earlier];
              next.splice(index, 1);
              next.splice(index - 1, 0, item);
              setEarlier(next);
            }}
          >
            <ArrowUp aria-hidden />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ui-touch-target"
          aria-label={m.book_chapter_search_remove({ name: label }, o)}
          onClick={(event) => {
            const listItem = event.currentTarget.closest('li');
            const next = (listItem?.nextElementSibling ?? listItem?.previousElementSibling)?.querySelector('a');
            if (next) next.focus();
            else {
              const control = holderControl.current;
              const details = control?.closest('details');
              (details && !details.open ? details.querySelector('summary') : control)?.focus();
            }
            if (index === undefined) setDirect(undefined);
            else setEarlier(earlier.filter((pick) => pick !== item));
          }}
        >
          <X aria-hidden />
        </Button>
      </div>
    );
  }
  const picker = {
    required,
    requireLanguage,
    scope,
    viewer,
    generation,
    titles,
    direct,
    earlier,
    pick(chapter: Picked, first: boolean) {
      if (first) setEarlier([...earlier, chapter]);
      else {
        setDirect(chapter);
        setEarlier(earlier.filter((item) => item.row.statement !== chapter.row.statement));
      }
    },
  };
  const manual = (
    <div className="space-y-2">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <ChoiceField
          wrap
          ref={holderControl}
          label={m.book_catalogue_parent({}, o)}
          value={holder}
          onValueChange={setHolder}
          items={books.map(({ id, caption }) => ({ value: id, label: caption }))}
        />
        <label className="flex min-w-0 flex-col gap-1.5 font-medium">
          {m.manga_after_watched({}, o)}
          <Input
            value={watched}
            maxLength={128}
            autoComplete="off"
            onChange={(event) => setWatched(event.target.value)}
          />
        </label>
      </div>
      {book && <ChapterPicker key={book.id} book={book} {...picker} />}
    </div>
  );
  return (
    <div className="min-w-0 space-y-3">
      {!work && <p>{works.length ? m.manga_map_intro({}, o) : m.manga_after_unknown({}, o)}</p>}
      <div className="grid min-w-0 gap-2 sm:grid-cols-2">
        {works.length > 0 && (
          <div className="flex min-w-0 items-end gap-2">
            <div className="min-w-0 flex-1">
              <ChoiceField
                wrap
                label={m.manga_after_linked({}, o)}
                value={screen}
                onValueChange={setScreen}
                items={[
                  { value: '', label: m.access_choose({}, o) },
                  ...works.map(({ id, caption, title, type }) => ({
                    value: id,
                    label: titles && type === 'schema:Episode' && title ? caption + ' · ' + title : caption,
                  })),
                ]}
              />
            </div>
            {screenHref && work && (
              <Link
                href={screenHref}
                target="_blank"
                rel="noopener noreferrer"
                className="ui-touch-target inline-flex shrink-0 items-center justify-center rounded-full hover:bg-muted"
              >
                <span className="sr-only">{work.caption}</span>
                <ArrowUpRight className="size-4 shrink-0" aria-hidden />
                <span className="sr-only">{m.books_catalogue_new_tab({}, o)}</span>
              </Link>
            )}
          </div>
        )}
        <label className="ui-touch-target inline-flex items-center gap-2 self-end">
          <Checkbox checked={titles} onCheckedChange={setTitles} />
          {works.length ? m.manga_map_titles({}, o) : m.manga_after_titles({}, o)}
        </label>
      </div>
      {work ? (
        <>
          <EpisodeComparison key={work.id} screen={work} picker={picker} />
          <details className="space-y-2 border-t pt-2">
            <NativeDisclosureSummary className="font-medium">{m.manga_map_manual({}, o)}</NativeDisclosureSummary>
            {manual}
          </details>
        </>
      ) : (
        manual
      )}
      {!!picks.length && (
        <section className="space-y-2 border-t pt-3">
          <h3 className="text-base font-semibold">{m.manga_after_plan({}, o)}</h3>
          {sharedOrigin && <p className="text-muted-foreground">{sharedOrigin.caption}</p>}
          <div aria-live="polite" className="space-y-2">
            {direct && (
              <div>
                <p className="font-medium">{m.manga_after_jump({}, o)}</p>
                {entry(direct)}
              </div>
            )}
            {!!earlier.length && (
              <div>
                <p className="font-medium">{m.manga_after_gaps({}, o)}</p>
                <ol className="ms-5 list-decimal">
                  {earlier.map((item, i) => (
                    <li key={item.row.statement}>{entry(item, i)}</li>
                  ))}
                </ol>
              </div>
            )}
          </div>
          {picks.some((item, index) =>
            picks.some(
              (other, i) => i < index && item.row.id === other.row.id && other.row.statement !== item.row.statement,
            ),
          ) && <p className="font-medium">{planCopy[locale].same}</p>}
          <SaveReadingPlan
            context={scope.context}
            viewer={viewer}
            locale={locale}
            title={(work?.label || picks[0]!.book.label) + ' · ' + planCopy[locale].plan}
            stops={picks.map((item) => ({
              chapterId: item.row.id,
              holderId: item.book.id,
              statementId: item.row.statement,
              label: name(item),
              ...(item.language ? { language: item.language } : {}),
              ...(item.origin?.chapterId === item.row.id
                ? { origin: { id: item.origin.id, statement: item.origin.statement } }
                : {}),
            }))}
          />
          {text && <CopyPlan key={text} text={text} locale={locale} />}
        </section>
      )}
    </div>
  );
}

type Props = {
  subject: Subject;
  label: string;
  related: Related;
  rows: MangaReaderRow[];
  scope: Scope;
  link: PageLink;
};

function ContinuationVisit({ subject, label, related, rows, scope, link: Link }: Props) {
  const { viewer, generation, ready, unavailable } = useChapterViewer();
  const { locale } = scope;
  const o = { locale };
  const works = screenWorks(subject, related, scope);
  const books = holdersFor(subject, label, rows);
  return (
    <div className="max-w-3xl space-y-3 py-2 text-sm wrap-anywhere">
      {ready ? (
        <Planner
          key={JSON.stringify([viewer, generation, scope])}
          link={Link}
          {...{ works, books, scope, viewer, generation }}
        />
      ) : (
        <p role="status">{unavailable ? m.subject_section_failed({}, o) : m.subject_relation_loading({}, o)}</p>
      )}
    </div>
  );
}

export function MangaContinuation(props: Props) {
  const [visited, setVisited] = useState(false);
  const disclosure = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const open = () => {
      if (!disclosure.current || window.location.hash !== '#after-the-anime') return;
      disclosure.current.open = true;
      disclosure.current.scrollIntoView({ block: 'start' });
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  return (
    <details
      data-slot="manga-continuation"
      ref={disclosure}
      id="after-the-anime"
      className="min-w-0 scroll-mt-28"
      onToggle={(event) => {
        if (event.currentTarget.open) setVisited(true);
      }}
    >
      <NativeDisclosureSummary className="text-base font-semibold text-primary">
        {m.manga_after_title({}, { locale: props.scope.locale })}
      </NativeDisclosureSummary>
      {visited && <ContinuationVisit {...props} />}
    </details>
  );
}

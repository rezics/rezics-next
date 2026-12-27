import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { BookOpen } from 'lucide-react';
import { useId } from 'react';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import type { SavedChapterLabel } from './subject-contents-model';

/** The surrounding Subject or Edition row names the book. Only the saved release names this chapter. */
export function SavedChapterLink({
  href,
  saved,
  locale,
  editionRow,
}: {
  href: string;
  saved: SavedChapterLabel;
  locale: Locale;
  editionRow?: string;
}) {
  const description = useId();
  const language = saved.language && (languageName(saved.language, locale) ?? saved.language);
  const label = m.book_reader_checkpoint_resume({}, { locale });
  return (
    <a
      data-book-action={editionRow ? undefined : 'read'}
      href={href}
      hrefLang={saved.language}
      aria-label={label}
      aria-describedby={editionRow ? editionRow + ' ' + description : description}
      title={[saved.title, language].filter(Boolean).join(' · ')}
      className={cn(
        buttonVariants(),
        'ui-control h-auto min-h-11 min-w-0 max-w-full flex-col gap-0.5 rounded-3xl py-2 text-center whitespace-normal wrap-anywhere',
        !editionRow && 'w-full',
      )}
    >
      <span className="inline-flex items-center justify-center gap-1.5">
        <BookOpen aria-hidden className="size-4" />
        {label}
      </span>
      <span
        id={description}
        className="flex max-w-full items-baseline justify-center gap-x-1 text-xs font-normal text-primary-foreground/85"
      >
        <bdi className="line-clamp-2 min-w-0" lang={saved.language}>
          {saved.title}
        </bdi>
        {language && (
          <span className="max-w-[max(50%,6em)] shrink-0">
            · <bdi>{language}</bdi>
          </span>
        )}
      </span>
    </a>
  );
}

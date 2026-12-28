import { Button } from '@rezics/ui/shadcn/button';
import { Eye } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { languageName } from '../subject/language';
import { manuscriptCopy } from './manuscript-editor-copy';
import { sectionName, type ExportSection, type ManuscriptFormat } from './manuscript-export-text';

export function words(count: number, locale: Locale) {
  const label =
    new Intl.PluralRules(locale).select(count) === 'one' ? m.book_reader_words_one : m.book_reader_words_other;
  return label({ count: new Intl.NumberFormat(locale).format(count) }, { locale });
}

export function SectionText({ row, locale, format }: { row: ExportSection; locale: Locale; format: ManuscriptFormat }) {
  const label = m.studio_revision_id({}, { locale });
  return (
    <Dialog>
      <DialogTrigger
        render={
          <Button
            className="ui-control h-auto min-w-0 flex-1 justify-start py-2 text-start whitespace-normal wrap-anywhere"
            type="button"
            variant="ghost"
          />
        }
      >
        <span className="min-w-0 flex-1">
          <bdi>{sectionName(row, format)}</bdi>
          <span className="block text-xs font-normal text-muted-foreground">
            {words(row.words, locale)}
            {row.language && ' · ' + (languageName(row.language, locale) ?? row.language)}
            {row.older && ' · ' + manuscriptCopy[locale].pinned}
          </span>
        </span>
        <Eye aria-hidden />
      </DialogTrigger>
      <DialogContent className="gap-3 sm:max-w-2xl">
        <DialogTitle>
          <bdi>{sectionName(row, format)}</bdi>
        </DialogTitle>
        <p dir="auto" className="font-serif text-base leading-relaxed whitespace-pre-wrap">
          {row.text}
        </p>
        {row.older && <p className="mt-2">{m.studio_point_manuscript_newer({}, { locale })}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          {!row.language && m.book_reader_language_unknown({}, { locale })}
          <span>{row.licence === 'LicenseRef-rezics-terms' ? manuscriptCopy[locale].terms : row.licence}</span>
          {label}
          <ResourceIdentifier full label={label} value={row.revision} locale={locale} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

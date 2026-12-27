import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Download } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { proofContents, type EpubProof } from './manuscript-epub';
import { epubCopy } from './manuscript-epub-copy';
import { exportCopy } from './manuscript-export-copy';
import type { ExportRow, ManuscriptFormat } from './manuscript-export-text';

type Props = {
  locale: Locale;
  format: ManuscriptFormat;
  byline: string;
  rows: ExportRow[];
  notices: ReactNode;
  title: string;
  onTitle: (value: string) => void;
  busy: boolean;
  onEdit: () => void;
  onDownload: (proof: EpubProof) => void;
  children: ReactNode;
};

const pageSize = 8;

export function ManuscriptEpubProof({
  locale,
  format,
  byline,
  rows,
  notices,
  title,
  onTitle,
  busy,
  onEdit,
  onDownload,
  children,
}: Props) {
  const copy = epubCopy[locale];
  const entries = useMemo(() => proofContents(rows, format, byline), [rows, format, byline]);
  const [page, setPage] = useState(1);
  const start = (page - 1) * pageSize;
  const contents = m.studio_book_outline_heading({}, { locale });
  return (
    <>
      <div className="grid min-w-0 gap-2">
        <label className="grid gap-1.5 font-medium">
          {copy.title}
          <Input
            autoComplete="off"
            dir="auto"
            required
            aria-invalid={!title.trim()}
            maxLength={512}
            value={title}
            disabled={busy}
            onChange={(event) => onTitle(event.target.value)}
          />
        </label>
        {byline && <bdi>{byline}</bdi>}
        {notices}
        <p>{copy.scope}</p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="ui-control"
            disabled={!title.trim()}
            aria-disabled={busy || !title.trim()}
            onClick={() => !busy && onDownload({ title: title.trim(), entries })}
          >
            <Download aria-hidden />
            {(busy ? m.book_reader_epub_preparing : m.book_reader_epub_export)({}, { locale })}
          </Button>
          <Button type="button" variant="outline" className="ui-control" onClick={onEdit} disabled={busy}>
            {exportCopy[locale].edit}
          </Button>
        </div>
        {children}
      </div>
      <section aria-label={contents} className="min-w-0 space-y-2">
        <h4 className="font-medium">{contents}</h4>
        <CataloguePageNavigation
          page={page}
          pages={Math.ceil(entries.length / pageSize)}
          onPageChange={setPage}
          labels={{
            navigation: contents,
            previous: m.search_window_previous({}, { locale }),
            next: m.search_window_next({}, { locale }),
            page: (page) => m.library_window_number({ page }, { locale }),
          }}
        />
        <ol className="divide-y border-y">
          {entries.slice(start, start + pageSize).map((entry, index) => (
            <li key={start + index} style={{ paddingInlineStart: Math.min(entry.depth * 12, 84) }}>
              {entry.kind === 'part' ? (
                <p className="py-2 text-sm text-muted-foreground">
                  <bdi>{entry.title}</bdi>
                </p>
              ) : (
                <NativeDisclosure label={<bdi className="min-w-0 flex-1">{entry.title}</bdi>}>
                  <p
                    dir="auto"
                    lang={entry.language}
                    tabIndex={0}
                    className="max-h-[32dvh] overflow-auto font-serif text-base leading-relaxed whitespace-pre-wrap"
                  >
                    {entry.text}
                  </p>
                </NativeDisclosure>
              )}
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}

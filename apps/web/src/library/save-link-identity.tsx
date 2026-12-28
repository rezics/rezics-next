import { Cover } from '@rezics/ui/cover';
import { ChevronRightIcon } from 'lucide-react';
import type { SubjectFrameData } from '../features/pages/subject-identity-frame';
import { coverSrc } from '../media/cover-src';
import { coverOf, coverSubject } from '../media/summary';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ResourceIdentifier } from '../resource-identifier';
import { defaultReader } from '../subject/reader';

export function SaveLinkIdentity({
  frame,
  typeLabel,
  facts,
  locale,
  href,
}: {
  frame: SubjectFrameData;
  typeLabel: string | undefined;
  facts: string[];
  locale: Locale;
  href?: string;
}) {
  const title = frame.title.text || m.subject_value_unlabelled({}, { locale });
  const type =
    typeLabel ||
    (frame.type === 'schema:Book'
      ? m.work_franchise_kind_book({}, { locale })
      : frame.type === 'bf:Instance'
        ? m.bd_list_edition({}, { locale })
        : undefined);
  const details = [type, frame.date, ...facts].filter(Boolean).join(' · ');
  return (
    <div className="flex min-w-0 items-center gap-4">
      <Cover
        subject={coverSubject(frame.id, title, frame.summary, frame.type)}
        cover={coverOf(frame.summary)}
        size="sm"
        src={coverSrc}
        suitability={defaultReader.suitability}
        decorative
      />
      <div className="min-w-0 space-y-1 wrap-anywhere">
        <h2 lang={frame.title.lang ?? locale} dir="auto" className="text-lg font-semibold">
          {href ? (
            <a href={href}>
              {title} <ChevronRightIcon className="inline size-4 rtl:rotate-180" aria-hidden />
            </a>
          ) : (
            title
          )}
        </h2>
        {frame.original && (
          <p lang={frame.original.lang} dir="auto">
            {frame.original.text}
          </p>
        )}
        {details && (
          <p lang={locale} className="text-sm text-muted-foreground">
            {details}
          </p>
        )}
        <ResourceIdentifier value={frame.id} />
      </div>
    </div>
  );
}

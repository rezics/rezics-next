import { ExternalLink } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useId, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { defaultReader, type Reader } from '../../../subject/reader';
import { ReadingDate } from '../../pages/reading-date';
import { OverviewSection } from '../../pages/overview-section';
import { FactRow, FactRows, FactValue } from '../../pages/fact-rows';
import { CandidateValue } from '../../pages/scalar-value';
import { spoilerLevel, type Related } from '../../pages/shared';
import { SubjectArtwork, SubjectArtworkDisclosure } from '../subject-artwork/view';
import { galleryCopy } from '../subject-gallery/copy';
import { SubjectGallery } from '../subject-gallery/view';
import type { SoftwareOverviewReading } from './model';

/** Mount under the ordinary SubjectHeader title, before its existing actions. */
export function SoftwareOverviewLead({ reading, locale }: { reading: SoftwareOverviewReading; locale: string }) {
  const options = { locale: locale as never };
  const { description, website } = reading;
  const firstParagraph = description.text.trim().split(/\r?\n\s*\r?\n/, 1)[0];
  return (
    <>
      {firstParagraph && firstParagraph.length <= 160 && (
        <p lang={description.lang} className="max-w-prose text-pretty [overflow-wrap:anywhere]">
          {firstParagraph}
        </p>
      )}
      {website && (
        <a
          data-slot="software-website"
          className={cn(
            buttonVariants(),
            'h-auto min-h-11 w-fit max-w-full whitespace-normal [overflow-wrap:anywhere]',
          )}
          href={website}
        >
          {m.editor_open_link({}, options)}
          <ExternalLink aria-hidden="true" />
        </a>
      )}
    </>
  );
}

export function SoftwareSecondaryActions({ children, locale }: { children: ReactNode; locale: string }) {
  return children ? (
    <NativeDisclosure label={m.subject_book_more_actions({}, { locale: locale as never })}>{children}</NativeDisclosure>
  ) : null;
}

/** Native Gallery, About, version and licensing, then independent catalogue links. */
export function SoftwareOverview({
  reading,
  locale,
  related,
  reader = defaultReader,
  detailsHref,
  afterAbout,
  children,
}: {
  reading: SoftwareOverviewReading;
  locale: string;
  related: Related;
  reader?: Reader | undefined;
  detailsHref?: string | undefined;
  afterAbout?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  const options = { locale: locale as never };
  const { artwork, gallery, title, subject, links, quickFacts } = reading;
  const imagesTitle = m.thread_inspection_images_unit({}, options);
  const imageLabel = artwork.label.text || imagesTitle;
  return (
    <div data-slot="software-overview" className="min-w-0 space-y-6">
      {quickFacts.length > 0 && (
        <dl
          data-slot="software-quick-facts"
          className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-3 rounded-lg bg-muted/30 px-4 py-3 sm:flex sm:flex-wrap sm:gap-x-10"
        >
          {quickFacts.map(({ label, value, dateTime, dateValue }) => (
            <div key={label.text} className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
              <dt lang={label.lang} className="text-xs text-muted-foreground">
                {label.text}
              </dt>
              <dd className="text-sm font-semibold">
                {dateTime ? <ReadingDate value={dateValue} locale={locale} /> : value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {gallery && (
        <div data-slot="software-gallery" className="min-w-0 rounded-xl bg-muted/25 p-3 sm:p-5">
          <SubjectGallery
            subject={gallery.subject}
            definitions={gallery.definitions}
            locale={locale}
            reader={reader}
            messages={galleryCopy(locale)}
            imagesOnly
            previewSelectedImage
          />
        </div>
      )}
      {artwork.statements.length > 0 && (
        <OverviewSection headingId={`${id}-artwork`} title={imagesTitle}>
          <ul className="grid min-w-0 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
            {artwork.statements.map((statement) => (
              <li key={statement.id} className="min-w-0">
                <SubjectArtworkDisclosure
                  identity={JSON.stringify([subject, locale, statement])}
                  spoilerLevel={reader.spoilerLevel}
                  gated={spoilerLevel(statement) > reader.spoilerLevel}
                  label={m.subject_spoiler_show({}, options)}
                  hideLabel={m.subject_spoiler_hide({}, options)}
                >
                  <SubjectArtwork
                    subject={subject}
                    statement={statement}
                    title={title.text || m.subject_value_unlabelled({}, options)}
                    propertyLabel={imageLabel}
                    locale={locale}
                    suitability={reader.suitability}
                  />
                </SubjectArtworkDisclosure>
              </li>
            ))}
          </ul>
        </OverviewSection>
      )}
      {children}
      {afterAbout}
      {links.length > 0 && (
        <OverviewSection headingId={`${id}-links`} title={m.agent_links({}, options)} data-slot="software-fact-group">
          <FactRows>
            {links.map((field) => (
              <FactRow
                key={field.property}
                data-property={field.property}
                label={field.label.text || m.correction_url({}, options)}
                labelLang={field.label.lang}
                href={detailsHref}
              >
                <FactValue className="space-y-2 divide-y divide-border/60 [&>div+div]:pt-2 [&_a]:underline">
                  {field.statements.map((statement) => (
                    <div key={statement.id}>
                      <CandidateValue snak={statement} subject={subject} related={related} locale={locale} />
                    </div>
                  ))}
                </FactValue>
              </FactRow>
            ))}
          </FactRows>
        </OverviewSection>
      )}
    </div>
  );
}

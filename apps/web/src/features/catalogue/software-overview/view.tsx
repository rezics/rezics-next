import { ExternalLink } from 'lucide-react';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { useId, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { defaultReader, type Reader } from '../../../subject/reader';
import { OverviewSection } from '../../pages/overview-section';
import { FactRow, FactRows, FactValue } from '../../pages/fact-rows';
import { CandidateValue } from '../../pages/scalar-value';
import { spoilerLevel, type Related } from '../../pages/shared';
import { SubjectArtwork, SubjectArtworkDisclosure } from '../subject-artwork/view';
import type { SoftwareOverviewReading } from './model';

/** Mount under the ordinary SubjectHeader title, before its existing actions. */
export function SoftwareOverviewLead({ reading, locale }: { reading: SoftwareOverviewReading; locale: string }) {
  const options = { locale: locale as never };
  const { description, website } = reading;
  const firstParagraph = description.text.trim().split(/\r?\n\s*\r?\n/, 1)[0];
  return (
    <>
      {firstParagraph && firstParagraph.length <= 160 && (
        <p lang={description.lang} className="max-w-prose text-pretty text-muted-foreground [overflow-wrap:anywhere]">
          {firstParagraph}
        </p>
      )}
      {website && (
        <a
          data-slot="software-website"
          className={cn(buttonVariants(), 'h-auto min-h-9 w-fit max-w-full whitespace-normal [overflow-wrap:anywhere]')}
          href={website}
        >
          {m.editor_open_link({}, options)}
          <ExternalLink aria-hidden="true" />
        </a>
      )}
    </>
  );
}

/** The caller places the mounted About/remaining composition between artwork and catalogue details. */
export function SoftwareOverview({
  reading,
  locale,
  related,
  reader = defaultReader,
  detailsHref,
  children,
}: {
  reading: SoftwareOverviewReading;
  locale: string;
  related: Related;
  reader?: Reader | undefined;
  detailsHref?: string | undefined;
  children?: ReactNode;
}) {
  const id = useId();
  const options = { locale: locale as never };
  const { artwork, title, subject, links } = reading;
  const imagesTitle = m.thread_inspection_images_unit({}, options);
  const imageLabel = artwork.label.text || imagesTitle;
  return (
    <div data-slot="software-overview" className="min-w-0 space-y-8">
      {artwork.statements.length > 0 && (
        <OverviewSection headingId={`${id}-artwork`} title={imagesTitle}>
          <ul className="grid min-w-0 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(15rem,1fr))]">
            {artwork.statements.map((statement) => (
              <li key={statement.id} className="min-w-0 rounded-lg border border-border bg-muted/20 p-3">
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
      {links.length > 0 && (
        <OverviewSection headingId={`${id}-links`} title={m.agent_links({}, options)} data-slot="software-fact-group">
          <FactRows className="rounded-lg border border-border px-3 sm:px-4">
            {links.map((field) => (
              <FactRow
                key={field.property}
                data-property={field.property}
                label={field.label.text || m.correction_url({}, options)}
                labelLang={field.label.lang}
                href={detailsHref}
              >
                <FactValue className="space-y-2 [&_a]:underline">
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

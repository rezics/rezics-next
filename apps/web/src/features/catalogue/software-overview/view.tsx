import { ChevronDown, ExternalLink } from 'lucide-react';
import { ButtonGroup } from '@rezics/ui/shadcn/button-group';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { cn } from '@rezics/ui/utils';
import { useId, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { defaultReader, type Reader } from '../../../subject/reader';
import { OverviewSection } from '../../pages/overview-section';
import { CandidateValue } from '../../pages/scalar-value';
import { spoilerLevel, type Related } from '../../pages/shared';
import { SubjectArtwork, SubjectArtworkDisclosure } from '../subject-artwork/view';
import { galleryCopy } from '../subject-gallery/copy';
import { SubjectGallery } from '../subject-gallery/view';
import { SoftwareMetrics } from './metrics';
import { useSoftwareDemo } from './demo-presentation';
import type { SoftwareOverviewReading } from './model';

export function SoftwareProjectAction({ reading, locale }: { reading: SoftwareOverviewReading; locale: string }) {
  const demo = useSoftwareDemo(reading.subject);
  if (demo) {
    const { href, filename, manual } = demo.installation;
    return (
      <ButtonGroup data-slot="software-install-actions" className="h-11 w-full sm:w-40">
        <a href={href} download={filename} className={cn(buttonVariants(), 'h-11 min-w-0 flex-1 rounded-e-none')}>
          Install
        </a>
        <Popover>
          <PopoverTrigger
            aria-label="Manual install"
            render={<Button className="size-11 shrink-0 rounded-s-none border-s border-primary-foreground/35" />}
          >
            <ChevronDown aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[428px] max-w-[calc(100vw-2rem)]">
            <PopoverTitle>Manual install</PopoverTitle>
            <PopoverDescription>{manual}</PopoverDescription>
            <a href={href} download={filename} className="font-medium text-primary underline underline-offset-4">
              Download the sample
            </a>
          </PopoverContent>
        </Popover>
      </ButtonGroup>
    );
  }
  if (!reading.website) return null;
  return (
    <a
      data-slot="software-website"
      className={buttonVariants({
        variant: 'outline',
        size: 'lg',
        className: 'ui-control-lg w-full whitespace-normal wrap-anywhere',
      })}
      href={reading.website}
      target="_blank"
      rel="noopener noreferrer nofollow"
    >
      {m.software_project_website({}, { locale: locale as never })}
      <ExternalLink aria-hidden="true" />
    </a>
  );
}

export function SoftwareDeveloperLine({ subject, children }: { subject: string; children?: ReactNode }) {
  const demo = useSoftwareDemo(subject);
  if (!demo && !children) return null;
  return (
    <p data-slot="subject-creators" className="text-sm leading-relaxed text-muted-foreground wrap-anywhere">
      {children ?? demo?.developer}
    </p>
  );
}

/** The subject lead supplies the synopsis and primary action. Keep release provenance next to screenshots. */
export function SoftwareOverview({
  reading,
  locale,
  related,
  reader = defaultReader,
  destinations,
  afterAbout,
  children,
}: {
  reading: SoftwareOverviewReading;
  locale: string;
  related: Related;
  reader?: Reader | undefined;
  destinations?: ReactNode;
  afterAbout?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  const options = { locale: locale as never };
  const { artwork, gallery, title, subject, links, quickFacts, website } = reading;
  const relatedLinks = links.filter((field) => !website || field.property !== 'schema:url');
  const imagesTitle = m.thread_inspection_images_unit({}, options);
  const imageLabel = artwork.label.text || imagesTitle;
  const media = gallery || artwork.statements.length > 0;
  const details = afterAbout || quickFacts.length > 0 || relatedLinks.length > 0 || destinations;
  if (!media && !details && !children) return null;
  return (
    <div
      data-slot="software-overview"
      className={cn(
        'grid min-w-0 items-start gap-7',
        media && details && 'lg:grid-cols-[minmax(0,1.9fr)_minmax(18rem,1fr)] lg:gap-10',
      )}
    >
      {(media || children) && (
        <div className="min-w-0 space-y-6">
          {gallery && (
            <div data-slot="software-gallery" className="min-w-0 rounded-xl bg-muted/60">
              <SubjectGallery
                subject={gallery.subject}
                related={gallery.related}
                definitions={gallery.definitions}
                locale={locale}
                reader={reader}
                messages={galleryCopy(locale)}
                imagesOnly
                previewSelectedImage
                carousel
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
        </div>
      )}
      {details && (
        <div className="min-w-0 space-y-7">
          {afterAbout ?? <SoftwareMetrics facts={quickFacts} locale={locale} />}
          {relatedLinks.length > 0 && (
            <OverviewSection
              headingId={`${id}-links`}
              title={m.agent_links({}, options)}
              headingClassName="text-xl"
              data-slot="software-fact-group"
            >
              <dl className="min-w-0 space-y-4 text-sm">
                {relatedLinks.map(({ label, property, statements }) => (
                  <div data-property={property} key={property}>
                    <dt lang={label.lang} className="font-medium text-muted-foreground first-letter:uppercase">
                      {label.text || m.correction_url({}, options)}
                    </dt>
                    {statements.map((statement) => (
                      <dd
                        key={statement.id}
                        className="min-w-0 border-b border-border/60 py-2 wrap-anywhere last:border-b-0"
                      >
                        <CandidateValue snak={statement} subject={subject} related={related} locale={locale} />
                      </dd>
                    ))}
                  </div>
                ))}
              </dl>
            </OverviewSection>
          )}
          {destinations}
        </div>
      )}
    </div>
  );
}

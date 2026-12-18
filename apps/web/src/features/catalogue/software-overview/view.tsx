import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { ButtonGroup } from '@rezics/ui/shadcn/button-group';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { cn } from '@rezics/ui/utils';
import { Children, useId, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import { defaultReader, type Reader } from '../../../subject/reader';
import { ReadingDate } from '../../pages/reading-date';
import { OverviewSection } from '../../pages/overview-section';
import { DescriptionPassage } from '../../pages/subject-passage';
import { CandidateValue } from '../../pages/scalar-value';
import { spoilerLevel, type Related } from '../../pages/shared';
import { SubjectArtwork, SubjectArtworkDisclosure } from '../subject-artwork/view';
import { galleryCopy } from '../subject-gallery/copy';
import { SubjectGallery } from '../subject-gallery/view';
import { SoftwareMetrics, softwareDetailRail } from './metrics';
import { useSoftwareDemo } from './demo-presentation';
import type { SoftwareOverviewReading } from './model';

export function SoftwareOverviewLead({ reading }: { reading: SoftwareOverviewReading }) {
  const demo = useSoftwareDemo(reading.subject);
  const { description } = reading;
  if (demo) return <p className="text-sm leading-6 text-muted-foreground">{demo.developer}</p>;
  const firstParagraph = description.text.trim().split(/\r?\n\s*\r?\n/, 1)[0];
  return firstParagraph && firstParagraph.length <= 160 ? (
    <p lang={description.lang} className="max-w-prose text-pretty [overflow-wrap:anywhere]">
      {firstParagraph}
    </p>
  ) : null;
}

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
      className={buttonVariants({ size: 'lg', className: 'ui-control-lg w-fit' })}
      href={reading.website}
    >
      {m.editor_open_link({}, { locale: locale as never })}
      <ExternalLink aria-hidden="true" />
    </a>
  );
}

export function SoftwareSecondaryActions({ children, locale }: { children: ReactNode; locale: string }) {
  return children ? (
    <NativeDisclosure label={m.subject_book_more_actions({}, { locale: locale as never })}>{children}</NativeDisclosure>
  ) : null;
}

export function SoftwareDeveloperLine({ subject, children }: { subject: string; children?: ReactNode }) {
  const demo = useSoftwareDemo(subject);
  const names = Children.toArray(children);
  if (!demo && !names.length) return null;
  return (
    <p data-slot="subject-creators" className="text-sm leading-relaxed text-muted-foreground wrap-anywhere">
      {names.length ? names : demo?.developer}
    </p>
  );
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
  const { artwork, gallery, title, subject, links, quickFacts, description } = reading;
  const demo = useSoftwareDemo(subject);
  const body = demo
    ? description.text
        .trim()
        .split(/\r?\n\s*\r?\n/)
        .slice(1)
        .join('\n\n')
    : '';
  const releaseDate = quickFacts.find((fact) => fact.dateTime)?.dateValue;
  const imagesTitle = m.thread_inspection_images_unit({}, options);
  const imageLabel = artwork.label.text || imagesTitle;
  return (
    <div data-slot="software-overview" className="min-w-0">
      <SoftwareMetrics demo={demo?.metrics} facts={quickFacts} locale={locale} />
      {gallery && (
        <div data-slot="software-gallery" className="min-w-0 bg-muted/60">
          <SubjectGallery
            subject={gallery.subject}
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
      <div className={`${softwareDetailRail} flex flex-col gap-8 pt-2 sm:gap-10`}>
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
        {demo && body ? (
          <OverviewSection
            data-slot="software-about"
            headingId={`${id}-about`}
            title={demo.subtitle}
            headingClassName="text-2xl"
            className="mt-4 sm:max-w-3/4"
          >
            <DescriptionPassage text={body} language={description.lang} locale={locale} />
          </OverviewSection>
        ) : (
          children
        )}
        {demo && afterAbout && releaseDate ? (
          <section
            data-slot="software-current-panel"
            aria-labelledby={`${id}-current`}
            className="grid gap-4 rounded-xl bg-card p-4 shadow-sm"
          >
            <header className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <h2 id={`${id}-current`} className="text-lg font-semibold">
                {demo.release.title}
              </h2>
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <ReadingDate value={releaseDate} locale={locale} />
                <Popover>
                  <PopoverTrigger className="rounded-sm font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">
                    {m.subject_details({}, options)}
                  </PopoverTrigger>
                  <PopoverContent align="end" className="max-h-[70dvh] max-w-[calc(100vw-2rem)] overflow-auto">
                    <PopoverTitle className="sr-only">{m.subject_releases({}, options)}</PopoverTitle>
                    {afterAbout}
                  </PopoverContent>
                </Popover>
              </div>
            </header>
            <ul className="list-disc space-y-1 ps-6 text-sm">
              {demo.release.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </section>
        ) : (
          afterAbout
        )}
        {demo?.links.length || links.length ? (
          <OverviewSection
            headingId={`${id}-links`}
            title={m.agent_links({}, options)}
            headingClassName="text-lg"
            data-slot="software-fact-group"
          >
            <ul className="divide-y divide-border overflow-hidden rounded-xl bg-card shadow-sm">
              {demo
                ? demo.links.map(({ label, href }) => (
                    <li key={href}>
                      <a
                        href={href}
                        className="flex min-h-[63px] min-w-0 items-center gap-4 px-4 py-3 [overflow-wrap:anywhere] hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                      >
                        <span className="flex min-w-0 grow flex-col">
                          <span className="text-sm font-medium">{label}</span>
                          <span className="text-sm text-muted-foreground">{href}</span>
                        </span>
                        <ExternalLink aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                      </a>
                    </li>
                  ))
                : links.flatMap((field) =>
                    field.statements.map((statement) => (
                      <li
                        data-property={field.property}
                        key={statement.id}
                        className="flex min-h-[63px] items-center justify-between gap-4 px-4 py-3 text-sm [overflow-wrap:anywhere]"
                      >
                        <div className="min-w-0">
                          <p lang={field.label.lang} className="font-medium">
                            {field.label.text || m.correction_url({}, options)}
                          </p>
                          <CandidateValue snak={statement} subject={subject} related={related} locale={locale} />
                        </div>
                        {detailsHref && (
                          <a href={detailsHref} aria-label={m.subject_details({}, options)}>
                            <ChevronRight aria-hidden="true" className="size-5 rtl:rotate-180" />
                          </a>
                        )}
                      </li>
                    )),
                  )}
            </ul>
          </OverviewSection>
        ) : null}
        {demo && (
          <aside className="flex flex-col items-start gap-6 border-t border-border pt-6 text-sm text-muted-foreground">
            <ul aria-label="Tags" className="flex flex-wrap gap-2">
              {demo.tags.map(({ label, href }) => (
                <li key={href}>
                  <a href={href} className="rounded-md bg-muted px-2 py-1 text-xs text-foreground hover:underline">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">Available architectures</p>
              {demo.architectures.map((architecture) => (
                <span key={architecture} className="rounded-md bg-muted px-2 py-1 font-mono text-xs">
                  {architecture}
                </span>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

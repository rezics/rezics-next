import { useContext, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';
import type { OverviewValue, Section } from './overview';
import { OverviewContext } from './overview-context';
import { PageReadState } from './page-read-state';
import { ChevronRight } from 'lucide-react';
import { formatCount, type Count } from '../count';
import { PlainLink, type PageLink } from './shared';

export const headingClass =
  'text-2xl leading-snug font-semibold tracking-tight text-balance in-data-[heading-scale=lg]:text-3xl';
export const sectionClass = 'min-w-0 space-y-4 in-data-[density=compact]:space-y-3';
const anchorClass = 'scroll-mt-32';
const sectionTitleClass = `${headingClass} min-w-0 max-w-full [overflow-wrap:anywhere]`;
type HeadingProps = {
  headingId: string;
  title: string;
  titleLang?: string | undefined;
  headingClassName?: string | undefined;
  headingProps?: Pick<ComponentProps<'h2'>, 'ref' | 'tabIndex'> | undefined;
  count?: ReactNode;
  action?: ReactNode;
  href?: string | null | undefined;
  link?: PageLink | undefined;
};

export function OverviewTitle({ title, href, link: Link = PlainLink }: Pick<HeadingProps, 'title' | 'href' | 'link'>) {
  if (!href) return title;
  return (
    <Link
      href={href}
      data-slot="see-all"
      className="inline-block min-h-[44px] min-w-[44px] max-w-full content-center align-middle text-pretty wrap-anywhere rounded-sm underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
    >
      {title}
      <ChevronRight
        aria-hidden="true"
        className="ms-[4px] inline size-[min(0.9em,24px)] align-[-0.12em] text-primary rtl:rotate-180"
      />
    </Link>
  );
}

export function OverviewHeading({
  headingId,
  title,
  titleLang,
  headingClassName,
  headingProps,
  count,
  href,
  link,
  action,
}: HeadingProps) {
  return (
    <div
      data-slot="subject-section-heading"
      className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-x-4"
    >
      <div
        className={cn(
          'flex min-w-0 max-w-full sm:flex-[1_1_12rem]',
          href
            ? 'items-center gap-1.5 [&>[data-slot=count]]:max-w-[35%] [&>[data-slot=count]]:shrink-0'
            : 'flex-wrap items-baseline gap-x-3 gap-y-1',
        )}
      >
        <h2 {...headingProps} id={headingId} lang={titleLang} className={cn(sectionTitleClass, headingClassName)}>
          <OverviewTitle title={title} href={href} link={link} />
        </h2>
        {count}
      </div>
      {action}
    </div>
  );
}

export function OverviewSection({
  headingId,
  title,
  titleLang,
  headingClassName,
  headingProps,
  count,
  action,
  href,
  link,
  className,
  children,
  ...section
}: ComponentProps<'section'> & HeadingProps) {
  return (
    <section {...section} aria-labelledby={headingId} className={cn(sectionClass, className)}>
      <OverviewHeading
        {...{ headingId, title, titleLang, headingClassName, headingProps, count, action, href, link }}
      />
      {children}
    </section>
  );
}

export function OverviewSectionCount({ count, locale }: { count?: Count | undefined; locale: string }) {
  if (count === undefined) return null;
  return (
    <span
      data-slot="count"
      className="max-w-full text-sm font-medium text-muted-foreground tabular-nums [overflow-wrap:anywhere]"
    >
      {formatCount(count, locale)}
    </span>
  );
}

export function useOverview(id: unknown): { value: OverviewValue; section: Section | undefined } | null {
  const value = useContext(OverviewContext);
  if (!value) return null;
  return { value, section: value.sections.get(typeof id === 'string' ? id : '') };
}

export { viewHref } from './overview-context';

/** A preview shows its count and links to the full view when there is more. */
export function Preview({
  slot,
  id,
  title,
  titleLang,
  count,
  more,
  href,
  locale,
  children,
}: {
  slot: string;
  id: string;
  title: string;
  titleLang?: string | undefined;
  count?: Count | undefined;
  more: boolean;
  href: string | null;
  locale: string;
  children: ReactNode;
}) {
  return (
    <OverviewSection
      id={id}
      data-slot={slot}
      headingId={`${id}-title`}
      title={title}
      titleLang={titleLang}
      count={<OverviewSectionCount count={count} locale={locale} />}
      href={more ? href : null}
      className={anchorClass}
    >
      {children}
    </OverviewSection>
  );
}

/** A section whose read did not succeed says so with a retry; the rest of the page is unaffected. */
export function Failed({
  slot,
  id,
  title,
  titleLang,
  locale,
}: {
  slot: string;
  id: string;
  title: string;
  titleLang?: string | undefined;
  locale: string;
}) {
  const value = useContext(OverviewContext);
  const section = value?.sections.get(id);
  const failure = section && !section.ok ? section : {};
  return (
    <OverviewSection
      id={id}
      data-slot={slot}
      data-state="failed"
      headingId={`${id}-title`}
      title={title}
      titleLang={titleLang}
      className={anchorClass}
    >
      <PageReadState key={JSON.stringify(failure)} failure={failure} locale={locale} describedBy={`${id}-title`} />
    </OverviewSection>
  );
}

import { useContext, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@rezics/ui/utils';
import type { OverviewValue, Section } from './overview';
import { OverviewContext } from './overview-context';
import { PageReadState } from './page-read-state';
import { m } from '../../paraglide/messages.js';
import { formatCount, type Count } from '../count';
import { linkClass, linkColor } from './shared';

export const headingClass =
  'text-2xl leading-snug font-semibold tracking-tight text-balance in-data-[heading-scale=lg]:text-3xl';
export const sectionClass = 'min-w-0 space-y-4 in-data-[density=compact]:space-y-3';
const anchorClass = 'scroll-mt-32';
const sectionTitleClass = `${headingClass} min-w-0 max-w-full [overflow-wrap:anywhere]`;
const sectionActionClass = `${linkClass} ${linkColor} inline-flex max-w-full items-center text-sm font-medium whitespace-normal [overflow-wrap:anywhere] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`;

/** A subject section names its region from one visible heading, with space for counts and actions to wrap. */
export function OverviewSection({
  headingId,
  title,
  titleLang,
  headingClassName,
  headingProps,
  count,
  action,
  className,
  children,
  ...section
}: ComponentProps<'section'> & {
  headingId: string;
  title: string;
  titleLang?: string | undefined;
  headingClassName?: string | undefined;
  headingProps?: Pick<ComponentProps<'h2'>, 'ref' | 'tabIndex'>;
  count?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section {...section} aria-labelledby={headingId} className={cn(sectionClass, className)}>
      <div
        data-slot="subject-section-heading"
        className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:flex-wrap sm:items-baseline sm:justify-between sm:gap-x-4"
      >
        <div className="flex min-w-0 max-w-full flex-wrap items-baseline gap-x-3 gap-y-1 sm:flex-[1_1_12rem]">
          <h2 {...headingProps} id={headingId} lang={titleLang} className={cn(sectionTitleClass, headingClassName)}>
            {title}
          </h2>
          {count}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function OverviewSectionCount({ count, locale }: { count?: Count | undefined; locale: string }) {
  if (count === undefined) return null;
  return (
    <span data-slot="count" className="max-w-full text-sm text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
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
      action={
        more &&
        href && (
          <a data-slot="see-all" href={href} aria-describedby={`${id}-title`} className={sectionActionClass}>
            {m.subject_view_all({ label: title }, { locale: locale as never })}
          </a>
        )
      }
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

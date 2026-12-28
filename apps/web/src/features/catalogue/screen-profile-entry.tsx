import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { StatementChoice } from './assertion-reading';
import { catalogueEntries } from './catalogue-entry';
import {
  screenCurrentSourceAddress,
  screenCurrentVisitAvailable,
  screenCurrentVisitHref,
  type ScreenCurrentVisit,
} from './screen-current-visit';
import { isScreenType } from './contract/media-types';
import { m } from '../../paraglide/messages.js';

export function ScreenProfileEntry({
  id,
  label = '',
  locale,
  visit,
  inspect,
  inspectNumber,
  selected,
  quiet = false,
  targetId,
  context,
  realm,
  source,
  type,
  definition,
}: {
  id?: string;
  label?: string;
  locale: string;
  visit?: ScreenCurrentVisit;
  inspect?: string;
  inspectNumber?: number | undefined;
  selected?: boolean;
  quiet?: boolean;
  targetId?: string;
  context?: string;
  realm?: string;
  source?: string;
  type?: string;
  definition?: string;
}) {
  const entry = catalogueEntries.screen({ id, label, locale });
  let admittedVisit = visit;
  const hasReadingAddress =
    context !== undefined ||
    realm !== undefined ||
    source !== undefined ||
    type !== undefined ||
    definition !== undefined;
  if (!admittedVisit && id && context && source && type && definition && isScreenType(type)) {
    const address = new URL(source, 'https://rezics.invalid');
    const previous =
      address.origin === 'https://rezics.invalid'
        ? screenCurrentSourceAddress(address.pathname, address.search, address.hash, locale, id)
        : undefined;
    if (previous) {
      const candidate: ScreenCurrentVisit = {
        version: 1,
        subject: id,
        type: type as ScreenCurrentVisit['type'],
        context,
        ...(realm ? { realm } : {}),
        locale,
        definition,
        source: previous,
      };
      if (screenCurrentVisitAvailable(entry.href, candidate)) admittedVisit = candidate;
    }
  }
  if (hasReadingAddress && !admittedVisit) return null;
  const href = admittedVisit ? screenCurrentVisitHref(entry.href, admittedVisit) : visit ? undefined : entry.href;
  if (!href) return null;
  return (
    <a
      id={targetId}
      aria-current={selected ? 'true' : undefined}
      aria-label={
        inspect
          ? [
              m.screen_visit_inspect({}, { locale: locale as never }),
              inspect,
              inspectNumber &&
                m.graph_explore_statement_number({ number: String(inspectNumber) }, { locale: locale as never }),
            ]
              .filter(Boolean)
              .join(' · ')
          : undefined
      }
      className={cn(
        quiet && !inspectNumber
          ? 'inline-block text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline'
          : buttonVariants({ variant: selected ? 'default' : 'outline', size: 'sm' }),
        'ui-control-sm shrink max-w-full whitespace-normal text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
      )}
      href={href}
    >
      {inspectNumber ? (
        <StatementChoice number={inspectNumber} locale={locale} selected={!!selected} />
      ) : inspect ? (
        m.screen_visit_inspect({}, { locale: locale as never })
      ) : (
        entry.label
      )}
    </a>
  );
}

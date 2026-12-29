import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { catalogueWebUrl } from '@rezics/definitions/contract';
import { m } from '../../paraglide/messages.js';
import { useState, type ComponentType, type ReactNode } from 'react';
import type { Related, Subject, Summary } from '../../subject/read-contract';
import type { pageText } from './reading-values';
export { bestRank, fieldLabel, isRecord, pageText, spoilerLevel, type Snak, type Stmt } from './reading-values';

export type { Related, Subject, Summary };

export type LinkProps = {
  target?: '_blank';
  rel?: string;
  href: string;
  lang?: string | undefined;
  className?: string | undefined;
  children: ReactNode;
};
export type PageLink = ComponentType<LinkProps>;

export type Sources = {
  credit: NonNullable<Summary['cover']>['credit'] | null;
  records: unknown[];
};

export type OverviewSources = Sources & {
  selection?: {
    id: string;
    revision: Subject['revision'];
    related: Related;
    fields: import('../catalogue/source-fields').SourceField[];
    watches?: import('../catalogue/watch-evidence').WatchDestinations;
    detailSources?: import('./detail-sources').DetailSources | undefined;
    labelFor: (property: string) => ReturnType<typeof pageText>;
  };
};

export const linkClass = 'underline-offset-4';
export const linkColor = 'text-primary';

/** Forward the anchor events and ref supplied by composed controls such as a resource preview. */
export function PlainLink(props: LinkProps) {
  return <a {...props} />;
}

/** Only absolute web URLs become external links, including in references. */
export function webUrl(value: string): boolean {
  return !!catalogueWebUrl(value);
}

export function ExternalValue({ value }: { value: string }) {
  return webUrl(value) ? (
    <a className={`${linkClass} ${linkColor} break-all`} href={value}>
      {value}
    </a>
  ) : (
    <span>{value}</span>
  );
}

/** Keep the native fact/inspection owners mounted inside a secondary, keyboard-accessible disclosure. */
export function ProfileDetails({
  children,
  locale,
  reveal,
  onOpenChange,
}: {
  children: ReactNode;
  locale: string;
  reveal?: string | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
}) {
  const [expanded, setExpanded] = useState(!!reveal);
  const [lastReveal, setLastReveal] = useState(reveal);
  // Commit the open attribute before a returning native inspection restores keyboard focus.
  if (lastReveal !== reveal) {
    setLastReveal(reveal);
    if (reveal) setExpanded(true);
  }
  return (
    <details
      open={expanded}
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
        onOpenChange?.(event.currentTarget.open);
      }}
      data-slot="people-profile-details"
      className="min-w-0"
    >
      <DisclosureSummary className="flex min-h-9 w-full items-center gap-2 text-sm font-medium">
        {m.subject_details({}, { locale: locale as never })}
      </DisclosureSummary>
      <div className="min-w-0 space-y-6 pt-4 [overflow-wrap:anywhere]">{children}</div>
    </details>
  );
}

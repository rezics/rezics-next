import { catalogueWebUrl } from '@rezics/definitions/contract';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useHydrated } from '@tanstack/react-router';
import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { isExactRevisionCitation } from '../../threads/exact-revision-href';
import { wikiFollowUp } from './wiki-follow-up';
import type { Snak } from '../pages/shared';

/** Recognize a citation address only. Its reader checks disclosure again, including withdrawal. */
export function WikiCitation({ snak, locale, children }: { snak: Snak; locale: string; children: ReactNode }) {
  const hydrated = useHydrated();
  const href = snak.value.content;
  if (
    !hydrated ||
    ('watchDestination' in snak && snak.watchDestination) ||
    snak.property.id !== 'schema:url' ||
    snak.property.data_type !== 'url' ||
    snak.value.type !== 'value' ||
    typeof href !== 'string' ||
    !isExactRevisionCitation(href, window.location.origin)
  )
    return children;
  const revision = catalogueWebUrl(href)?.pathname.split('/').at(-1);
  if (!revision) return children;
  const o = { locale: locale as never };
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer nofollow"
      title={href}
      className="ui-touch-target inline-block min-h-9 text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
    >
      {wikiFollowUp(locale).cited} <bdi className="font-mono">{shortenIdentifier(revision)}</bdi>
      <ExternalLink aria-hidden="true" className="ms-1 inline size-3.5" />
      <span className="sr-only"> {m.catalogue_context_new_tab({}, o)}</span>
    </a>
  );
}

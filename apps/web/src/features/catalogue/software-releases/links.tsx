import type { MouseEventHandler } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { subjectHref } from '../../../subject/subject-href';
import { withSubjectVisitReturn } from '../../pages/subject-visit-navigation';
import { contextHref } from '../../pages/context-navigation';
import type { SoftwareDestination } from './model';

const textLink = 'font-medium underline underline-offset-4 [overflow-wrap:anywhere]';
export type Reading = { locale: string; realm?: string | undefined; returnTo?: string | undefined };

export function destinationHref(destination: SoftwareDestination, { locale, realm, returnTo }: Reading) {
  const href = subjectHref({ id: destination.id, label: destination.label }, locale).href;
  return withSubjectVisitReturn(contextHref(href, realm), returnTo ?? '', locale);
}

export function SubjectLink({
  destination,
  peers,
  onVisit,
  ...reading
}: Reading & {
  destination: SoftwareDestination;
  peers?: readonly string[] | undefined;
  onVisit?: MouseEventHandler<HTMLAnchorElement> | undefined;
}) {
  return (
    <a
      className={`ui-touch-target inline-flex max-w-full flex-wrap items-center gap-x-2 ${textLink}`}
      href={destinationHref(destination, reading)}
      onClick={onVisit}
    >
      <bdi lang={destination.lang}>{destination.label}</bdi>
      {peers && (
        <bdi className="font-mono text-xs text-muted-foreground">{shortenIdentifier(destination.id, peers)}</bdi>
      )}
    </a>
  );
}

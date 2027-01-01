import { slug } from '@rezics/definitions/slug';
import { useContext } from 'react';
import { OverviewContext } from '../features/pages/overview-context';
import { PageReadState } from '../features/pages/page-read-state';
import { pageText } from '../features/pages/reading-values';
import { withSubjectVisitReturn } from '../features/pages/subject-visit-navigation';
import { EventTimeline } from '../search/events/timeline';
import { useSession } from '../session/query';
import { rememberListOrigin } from './reading-origin';
import { receiveEventWindow, type ReceivedZonePage } from './receive';
import { zoneListMemberHref, zoneRouteHref, zoneVisitHref, type ZoneVisit } from './visit';

/** A source citation may be outside this Zone. Only the admitted Event rows prove membership. */
export function ZoneEventTimeline({
  page,
  visit,
  node,
  title,
}: {
  page: ReceivedZonePage;
  visit: ZoneVisit;
  node: string;
  title: unknown;
}) {
  const section = useContext(OverviewContext)?.sections.get(node);
  const session = useSession();
  const { locale, target, cursor, zoneId } = visit;
  const descriptor = section?.ok && section.read.kind === 'eventTimeline' ? section.read : undefined;
  const selection = visit.selection?.events ?? {};
  const result = section?.ok && descriptor && receiveEventWindow(section.body, descriptor, selection, cursor);
  if (!result || !descriptor || target.kind !== 'route')
    return (
      <PageReadState failure={section && !section.ok ? section : {}} locale={locale} href={zoneVisitHref(visit)} />
    );
  const members = new Set(result.events.map(({ id }) => id));
  return (
    <div
      data-zone-list={node}
      data-zone-timeline=""
      tabIndex={-1}
      className="min-w-0 scroll-mt-24"
      onClickCapture={(event) => rememberListOrigin(event, { visit })}
    >
      <EventTimeline
        locale={locale}
        title={pageText(title, locale).text.trim() || undefined}
        page={result}
        reader={JSON.stringify([session.state, session.subject, page.zone.revision])}
        scope={descriptor.scope}
        selection={selection}
        cursor={cursor}
        href={(next, token) =>
          zoneRouteHref(
            locale,
            zoneId,
            target.route,
            token,
            Object.keys(next).length ? { events: next } : undefined,
            node,
          )
        }
        subjectHref={(id, label) =>
          members.has(id)
            ? zoneListMemberHref({ page, visit }, node, id)
            : withSubjectVisitReturn(`/${locale}/subjects/${id}/${slug(label ?? '')}`, zoneVisitHref(visit), locale)
        }
      />
    </div>
  );
}

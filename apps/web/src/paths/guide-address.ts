import { parseZoneVisit, zoneVisitHref } from '../zones/visit';
import { routedIdPattern } from './address';

const routedId = new RegExp('^' + routedIdPattern + '$');

/** A primary page or one section on it. List positions and reader state cannot identify a guide passage. */
export function parseGuideAddress(id: string) {
  const visit = parseZoneVisit(id);
  if (
    !visit ||
    visit.target.kind !== 'route' ||
    visit.cursor ||
    visit.selection ||
    visit.focus?.includes('.') ||
    !routedId.test(visit.zoneId) ||
    zoneVisitHref(visit) !== id
  )
    return;
  return { locale: visit.locale, zoneId: visit.zoneId, route: visit.target.route, focus: visit.focus };
}

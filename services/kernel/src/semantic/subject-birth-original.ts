import type { Envelope } from '../events/log.ts';
import { partitionOf, routeOf } from '../route/contract.ts';
import { LINKS_CHANGED, SUBJECT_PAGE_DEPENDENCIES_CHANGED } from './events.ts';

/** Nominate one original from a whole Events-validated envelope at the
 * bounded projection cut. Each receiver still proves its own predecessor,
 * active placement, original, current inputs and right to apply. */
export function subjectBirthOriginal(origin: Envelope) {
  const { partition, epoch, position, events } = origin;
  const created = events[0];
  if (
    events.length > 16 ||
    created?.type !== 'com.rezics.subject.created.v1' ||
    !created.subject ||
    (created.data as { id: string }).id !== created.subject ||
    !Number.isInteger(epoch) ||
    epoch < 1 ||
    position < 1n
  )
    return;

  const subject = created.subject;
  const route = routeOf(subject);
  if (route === null || partitionOf(route) !== partition) return;
  const source = `urn:rezics:log:${partition}.${epoch}`;
  const sequence = position.toString().padStart(19, '0');
  const ids: string[] = [];
  for (const event of events) {
    if (
      event.subject !== subject ||
      event.source !== source ||
      event.sequence !== sequence ||
      !event.id ||
      ids.includes(event.id) ||
      (ids.length !== 0 && event.type !== LINKS_CHANGED && event.type !== SUBJECT_PAGE_DEPENDENCIES_CHANGED)
    )
      return;
    ids.push(event.id);
  }
  return { origin, route, subject, ids };
}

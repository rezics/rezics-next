import { PAGE_GLOBAL_CONTEXT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import type { ZonePageRequest, ZonePageResponse, ZonePublic } from '../../../../zones/appearance';
import { readListSelection } from '../../../../zones/visit';
import { eventExampleConfiguration } from './configuration';
import { exampleSubjects } from './subjects';
import type { Entry, Example } from './catalogue';
import { exampleWindow } from './window';
import { examples } from './source';
export { examples };

const subjects = exampleSubjects(examples);
export const candidates = subjects.candidates;
export const subjectRoutes = subjects.routes;

function details(row: Entry) {
  const document: CompositionDocument = {
    root: { props: {} },
    content: [{ type: 'SubjectHeader', props: { id: 'event' } }],
  };
  const context = { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } } as const;
  const body = subjects.read(row);
  const key = planReads(platformRegistry, document, { subject: row.id, context }).nodes.event!;
  return {
    subject: row.id,
    context,
    views: ['overview'],
    profile: 'event',
    template: { scope: 'type' as const, key: 'schema:Event' },
    document,
    reads: { [key]: { status: 200, body } },
  };
}

export function entryFor(example: Example, id: string) {
  return example.timelines.flatMap((timeline) => timeline.entries).find((row) => row.id === id);
}

export function exampleZonePage(
  example: Example,
  input: ZonePageRequest,
  cursor?: string,
): ZonePageResponse | undefined {
  const { configuration } = eventExampleConfiguration(example);
  const zone: ZonePublic = {
    id: example.zone.id,
    revision: '1',
    labels: configuration.labels,
    primaryLanguage: configuration.primaryLanguage,
    visibility: 'unlisted',
    appearance: {},
    navigation: configuration.pages.map(({ route }) => ({ route })),
  };
  const { target } = input;
  if ('subject' in target) {
    const row = entryFor(example, target.subject);
    if (!row || (target.view && target.view !== 'overview')) return;
    const { context: _context, ...subject } = details(row);
    return { ...subject, zone };
  }
  const { route } = target;
  const document = configuration.pages.find((page) => page.route === route)?.document;
  if (!document) return;
  const shell = { zone, profile: 'event', template: { scope: 'route' as const, key: route } };
  if (!route) return cursor || input.selection ? undefined : { ...shell, document, reads: {} };
  const timeline = example.timelines.find((item) => item.route === route);
  if (!timeline) return;
  const selection = readListSelection(input.selection);
  if (input.selection && !selection?.events) return;
  const key = planReads(platformRegistry, document, { subject: null }).nodes.timeline!;
  const body = exampleWindow(timeline, selection?.events ?? {}, input.languages?.[0] ?? 'en', cursor);
  return { ...shell, document, reads: { [key]: { status: 200, body } } };
}

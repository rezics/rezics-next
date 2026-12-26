import { chooseLabel } from '@rezics/definitions/language';
import { readNativeSpoilerLevel } from '@rezics/filter';
import type { Actor } from '../../request/access.ts';
import { routeOf } from '../../route/route.ts';
import type { CopyWorkWorkContext } from '../../semantic/copy-work-reader-port.ts';
import { FEED_PAGE_LIMIT, type FeedItem, type FeedWorkAuthor } from '../contract/index.ts';
import { feedIntroduction } from '../feed-summary.ts';
import { prepareWorkIntroductions } from '../reads.ts';
import type { FeedDependencies, FeedProducerCapabilities } from './feed-capabilities.ts';

type WorkRow = Extract<FeedItem, { destination: { kind: 'subject' }; source: 'following' | 'discovery' }>;

function recommendedWork(item: FeedItem): item is WorkRow {
  return (
    item.source !== 'continue' &&
    item.key.owner === 'semantic' &&
    item.destination.kind === 'subject' &&
    item.destination.id === item.key.id &&
    'creativeWork' in item.summary &&
    item.summary.creativeWork &&
    item.key.id === item.summary.id &&
    item.key.kind === item.summary.type &&
    item.key.route === routeOf(item.key.id)
  );
}

/** Credits keep the selected Work order. An editor or an unrelated creator cannot fill a missing author. */
function authorByline(id: string, context: CopyWorkWorkContext | undefined, languages: readonly string[]) {
  const authors = new Map<string, FeedWorkAuthor>();
  if (context?.state === 'current' && context.subjectId === id && context.creators.state === 'current') {
    for (const { property, sourceId, value, qualifiers } of context.creators.items) {
      if (sourceId !== id || property.id !== 'schema:author' || value.state !== 'value' || value.kind !== 'item')
        continue;
      if (
        qualifiers.state !== 'empty' &&
        (qualifiers.state !== 'current' ||
          qualifiers.items.some(
            (q) =>
              q.property.id === 'rezics:spoilerLevel' &&
              (q.value.state !== 'value' || q.value.kind !== 'quantity' || readNativeSpoilerLevel(q.value) !== '0'),
          ))
      )
        continue;
      const label = chooseLabel(value.labels, languages);
      if (label?.value.trim()) authors.set(value.id, { id: value.id, label });
    }
  }
  return [...authors.values()];
}

/** Only the selected page is enriched. Keep provisional placement keys inside Content until both owners close. */
export async function prepareFeedRecommendations(
  deps: Pick<FeedDependencies, 'pool' | 'access' | 'routeKey' | 'clock' | 'contentAccess'>,
  capabilities: FeedProducerCapabilities,
  items: readonly FeedItem[],
  actor: Actor,
  languages: readonly string[],
  deadline: number,
  classifyFailure: (error: unknown) => void,
) {
  if (items.length > FEED_PAGE_LIMIT) throw new RangeError('Too many Feed works');
  const selected = new Map(items.filter(recommendedWork).map((item) => [item.id, item.key.id]));
  if (!selected.size) return;
  const ids = [...new Set(selected.values())];
  const { pool, access, routeKey, clock } = deps;
  const semantic = { pool, access, routeKey, actor, deadline };
  const preferences = [
    ...new Set(languages.filter((tag) => tag.length <= 35 && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(tag))),
  ].slice(0, 8);
  // Missing optional sources leave the original card usable. Request-wide failures still propagate.
  const optional = async <T>(read: () => Promise<T>) => {
    try {
      return await read();
    } catch (error) {
      classifyFailure(error);
    }
  };
  const [artwork, presentation] = await Promise.all([
    optional(() =>
      capabilities.enrichment.readSubjectSummaryObservation(semantic, ids, {
        languages,
        displayFallback: true,
        exactSubjectCurrentness: true,
        coverAspectRatio: 16 / 9,
      }),
    ),
    optional(async () => {
      const visit = await capabilities.prepareListPresentationFacts({ ...semantic, coLocatedHomes: true }, ids, {
        recommendation: true,
        ...(preferences.length ? { languages: preferences } : {}),
      });
      const pins = visit.introductions;
      const finishBodies =
        pins &&
        (await optional(() =>
          prepareWorkIntroductions(
            { pool, clock, access: deps.contentAccess },
            [...pins].map(([subjectId, pin]) => ({ subjectId, ...pin })),
            { actor, deadline },
          ),
        ));
      return { visit, pins, finishBodies };
    }),
  ]);
  if (!artwork && !presentation) return;
  return async (admitted: FeedItem[]): Promise<FeedItem[]> => {
    if (!admitted.some((item) => selected.has(item.id))) return admitted;
    const [current, facts, bodies] = await Promise.all([
      artwork && optional(() => artwork.current()),
      presentation && optional(() => presentation.visit.finish()),
      presentation?.finishBodies && optional(presentation.finishBodies),
    ]);
    return admitted.map((item) => {
      if (!recommendedWork(item) || selected.get(item.id) !== item.key.id) return item;
      const id = item.key.id;
      const projected = current ? artwork?.summaries.get(id) : null;
      const display =
        projected?.id === id && projected.type === item.key.kind && projected.creativeWork ? projected : null;
      const work = facts?.get(id);
      const authors = authorByline(id, work?.id === id ? work.workContext : undefined, languages);
      const pin = work?.id === id ? presentation?.pins?.get(id) : undefined;
      const body = bodies?.get(id);
      const about = pin && body ? feedIntroduction(body, pin) : undefined;
      const { cover, description, ...core } = item.summary;
      const line = display ? display.description : description;
      return {
        ...item,
        summary: {
          ...core,
          cover: display ? display.cover : cover,
          ...(line ? { description: line } : {}),
          ...(authors.length ? { authors } : {}),
          ...(about ? { about } : {}),
        },
      };
    });
  };
}

// W1 uses the same cited work and correction as the two-Realm Character journey.
import { isDeepStrictEqual } from 'node:util';
import { bundledDigest } from '@rezics/definitions/bundled';
import { slug } from '@rezics/definitions/slug';
import {
  localeChain,
  PAGE_GLOBAL_CONTEXT,
  planReads,
  platformRegistry,
  profileDigest,
  resolveView,
} from '../../packages/composition/src/index.ts';
import platform from '../../packages/composition/profiles/platform.json' with { type: 'json' };
import classics from '../../fixtures/literature/classics.json' with { type: 'json' };

const type = 'wd:Q95074';
const locale = 'zh-Hant';
const work = classics.works.find(({ key }) => key === 'dream-of-the-red-chamber');
const character = work.characters[0];
const profile = profileDigest(platform);
const { document, scope, key } = resolveView(platform, { type }, 'overview');
const nodes = [
  'subject-header',
  'appearances',
  'side-stories',
  'adaptations',
  'versions',
  'related',
  'threads',
  'lists',
];

function cited(fact, id, property, content) {
  const source = fact?.references?.[0]?.parts?.[0];
  return (
    fact?.id === id &&
    fact.property?.id === property &&
    fact.value?.type === 'value' &&
    isDeepStrictEqual(fact.value.content, content) &&
    Array.isArray(fact.references) &&
    fact.references.length === 1 &&
    Array.isArray(fact.references[0]?.parts) &&
    fact.references[0].parts.length === 1 &&
    source?.property?.id === 'schema:url' &&
    source.value?.type === 'value' &&
    source.value.content === work.source
  );
}

function matchesChild(node, child, wiki, context, pinned) {
  const { status, body } = child ?? {};
  // Presentation closes only this slot on a selected Realm before dispatching any read.
  if (node === 'lists')
    return context
      ? status === 503 && isDeepStrictEqual(body, { code: 'dependency_unavailable' })
      : status === 403 && body?.code === 'platform_closed';
  if (status !== 200 || !body) return false;
  if (node === 'subject-header') {
    const subject = body.subject;
    const aliases = subject?.statements?.['schema:alternateName'];
    return (
      body.account === null &&
      typeof body.related === 'object' &&
      body.related !== null &&
      !Array.isArray(body.related) &&
      body.viewerActions?.state !== 'unavailable' &&
      subject?.id === wiki.id &&
      subject.type === type &&
      subject.context === (context?.id ?? PAGE_GLOBAL_CONTEXT) &&
      subject.labels?.[locale] === character.label[locale] &&
      Array.isArray(aliases) &&
      aliases.length === 1 &&
      cited(aliases[0], pinned ? wiki.statementId : wiki.candidate, 'schema:alternateName', {
        language: 'en',
        text: pinned ? 'Baoyu' : character.label.en,
      })
    );
  }
  if (node === 'threads') {
    const placeId = context?.population.id ?? PAGE_GLOBAL_CONTEXT;
    return (
      body.context?.subject?.id === wiki.id &&
      body.context.kind === 'discussion' &&
      body.context.place?.id === placeId &&
      body.context.place.kind === (context ? 'realm' : 'global') &&
      body.context.place.title === context?.population.title &&
      body.entry?.state === 'current' &&
      body.entry.actions?.createThread === 'sign-in' &&
      isDeepStrictEqual(body.entry.request, { subjectId: wiki.id, placeId, kind: 'discussion' }) &&
      isDeepStrictEqual(body.threads, []) &&
      body.next === null
    );
  }
  if (!Array.isArray(body.links) || body.next !== null || body.partial || body.freshness?.caught_up !== true)
    return false;
  if (node !== 'appearances') return body.links.length === 0;
  const [credit] = body.links;
  return (
    body.links.length === 1 &&
    credit?.subject === wiki.workId &&
    credit.type === 'schema:Book' &&
    credit.label === work.title[locale] &&
    credit.property === 'schema:character' &&
    credit.statement === wiki.creditId &&
    cited(credit.assertion, wiki.creditId, 'schema:character', wiki.id)
  );
}

/** Freeze the expected reads before dispatch. Never derive the expected slots from a candidate response. */
export function characterOverviews(wiki) {
  const realms = [wiki?.inherited, wiki?.pinned];
  const ids = [
    wiki?.id,
    wiki?.workId,
    wiki?.statementId,
    wiki?.candidate,
    wiki?.creditId,
    ...realms.flatMap((realm) => [realm?.realmId, realm?.contextId]),
  ];
  if (
    ids.some((id) => typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) ||
    new Set([...ids, PAGE_GLOBAL_CONTEXT]).size !== ids.length + 1 ||
    realms.some((realm) => typeof realm.title !== 'string' || !realm.title.trim())
  )
    throw new Error('Need a cited Character, distinct selected facts and two published Realm contexts');

  return ['global', 'inherited', 'pinned'].map((name) => {
    const realm = name === 'global' ? undefined : wiki[name];
    const context = realm && {
      id: realm.contextId,
      population: { kind: 'realm', id: realm.realmId, title: realm.title },
    };
    const plan = planReads(platformRegistry, document, { subject: wiki.id, account: null, context });
    const slots = nodes.map((node) => plan.nodes[node]);
    if (
      Object.keys(plan.reads).length !== nodes.length ||
      new Set(slots).size !== nodes.length ||
      slots.includes(undefined)
    )
      throw new Error('Review the Character Overview plan');
    return {
      name,
      body: {
        target: { subject: wiki.id, ...(realm && { realm: realm.realmId }) },
        languages: localeChain(locale).filter((language) => language !== 'en'),
        ...(!realm && {
          overviewAddress: { slug: slug(character.label[locale]), locale, unlabelled: '未標示的主題' },
        }),
      },
      observe(page) {
        const children = {};
        for (const node of nodes) {
          const child = page?.reads?.[plan.nodes[node]];
          const status = child?.status;
          children[node] = {
            status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : null,
            valid: matchesChild(node, child, wiki, context, name === 'pinned'),
          };
        }
        const valid =
          page?.subject === wiki.id &&
          page.profile === profile &&
          isDeepStrictEqual(page.template, { scope, key }) &&
          isDeepStrictEqual(page.document, document) &&
          isDeepStrictEqual(page.context, context) &&
          (realm
            ? page.overviewAddress === undefined
            : page.overviewAddress?.id === wiki.id && page.overviewAddress.labels?.[locale] === character.label[locale]) &&
          page.catalogue?.state === 'released' &&
          page.catalogue.type === type &&
          page.catalogue.digest === bundledDigest &&
          Object.hasOwn(page.catalogue.definitions?.types ?? {}, type) &&
          isDeepStrictEqual(page.unavailable, []) &&
          isDeepStrictEqual(page.viewer, {
            state: 'anonymous',
            context: context?.id ?? PAGE_GLOBAL_CONTEXT,
            actions: { statementPropose: 'denied' },
          }) &&
          page.actions?.status === 'ready' &&
          Array.isArray(page.actions.viewerActions) &&
          Object.keys(page.reads ?? {}).length === nodes.length &&
          Object.values(children).every((child) => child.valid);
        return { valid, children };
      },
    };
  });
}

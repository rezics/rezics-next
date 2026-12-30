import { documentTextOutsideSpoilers } from '@rezics/document';
import type { Actor } from '../../request/access.ts';
import type { SubjectIntroduction } from '../../semantic/index.ts';
import { ProblemError } from '../../http/problem-error.ts';
import { prepareSubjectIntroductions } from '../reads.ts';
import type { FeedDependencies, FeedProducerCapabilities } from './feed-capabilities.ts';

export type IntroductionDependencies = Pick<
  FeedDependencies,
  'pool' | 'access' | 'routeKey' | 'clock' | 'contentAccess'
>;
export type IntroductionCapabilities = Pick<FeedProducerCapabilities, 'prepareListPresentationFacts'>;

export function languagePreferences(languages: readonly string[]) {
  const preferences = [
    ...new Set(languages.filter((tag) => tag.length <= 35 && /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/.test(tag))),
  ].slice(0, 8);
  return preferences.length ? { languages: preferences } : {};
}

/** Keep provisional placements internal until both owners confirm the same Subject and exact Post. */
export async function prepareIntroductions(
  deps: IntroductionDependencies,
  capabilities: IntroductionCapabilities,
  ids: readonly string[],
  actor: Actor,
  languages: readonly string[],
  deadline: number,
) {
  const { pool, access, routeKey, clock } = deps;
  const visit = await capabilities.prepareListPresentationFacts(
    { pool, access, routeKey, actor, deadline, coLocatedHomes: true },
    ids,
    { recommendation: 'introductions', ...languagePreferences(languages) },
  );
  const pins = visit.introductions;
  const publication =
    pins &&
    (await prepareSubjectIntroductions(
      { pool, clock, access: deps.contentAccess },
      [...pins].map(([subjectId, pin]) => ({ subjectId, ...pin })),
      { actor, deadline },
    ));
  return {
    pins,
    readable: publication?.readable,
    readPosts: publication?.readPosts,
    async finish() {
      const [subjects, confirmed] = await Promise.all([visit.finish(), publication?.current()]);
      if (!subjects) throw new ProblemError('semantic_not_ready');
      const current = new Map<string, SubjectIntroduction>();
      for (const [id, pin] of pins ?? []) {
        if (subjects.get(id)?.id === id && confirmed?.has(id)) current.set(id, pin);
      }
      return current;
    },
  };
}

function samePin(left: SubjectIntroduction, right?: SubjectIntroduction) {
  return left.postId === right?.postId && left.revisionId === right.revisionId && left.language === right.language;
}

/** Search may test a bounded window before page selection. Only the final, dual-disclosed pins may be shown. */
export async function prepareAboutText(
  dependencies: IntroductionDependencies,
  capabilities: IntroductionCapabilities,
  {
    ids,
    actor,
    languages,
    deadline,
    match,
  }: {
    ids: readonly string[];
    actor: Actor;
    languages: readonly string[];
    deadline: number;
    match: (run: string) => string | undefined;
  },
) {
  const open = (reader: Actor) => prepareIntroductions(dependencies, capabilities, ids, reader, languages, deadline);
  const viewer = await open(actor);
  if (!viewer.readPosts) return;
  const guest = actor.kind === 'anonymous' ? viewer : await open({ kind: 'anonymous' });
  if (!guest.readPosts) return;

  const matches = new Map<string, SubjectIntroduction & { excerpt: string }>();
  for (const [id, post] of await guest.readPosts()) {
    const pin = guest.pins?.get(id);
    if (
      !pin ||
      !viewer.readable?.has(id) ||
      !samePin(pin, viewer.pins?.get(id)) ||
      post.id !== pin.postId ||
      post.revisionId !== pin.revisionId
    )
      continue;
    for (const run of documentTextOutsideSpoilers(post.body)) {
      const excerpt = match(run);
      if (!excerpt) continue;
      matches.set(id, { ...pin, excerpt });
      break;
    }
  }
  if (!matches.size) return;
  return {
    ids: new Set(matches.keys()),
    async finish() {
      const published = await guest.finish();
      const readable = guest === viewer ? published : await viewer.finish();
      for (const [id, pin] of matches)
        if (!samePin(pin, published.get(id)) || !samePin(pin, readable.get(id))) matches.delete(id);
      return matches;
    },
  };
}

import {
  definedViews,
  planReads,
  platformRegistry,
  profileDigest,
  resolveView,
  validateProfile,
  type PresentationProfile,
  type SelectedContext,
} from '@rezics/composition';
import profileJson from '@rezics/composition/profiles/platform.json';
import type { SubjectRead } from '@rezics/client';
import type { SubjectPageData } from '../../features/pages/subject';
import type { FakeRoute } from '../fake-modules';
import { classicBookDefinitions, classicSubjectRead } from '../fixtures/classic-books';
import { isRecord, languageList } from './languages';
import { interfaceCharacters, interfaceRealmHome, interfaceRealmId } from './realm-home-interface';
import { communityCharacter, communityCurrentEntry, communityThreadPage } from './subject-community';

function checkedProfile(value: unknown): asserts value is PresentationProfile {
  if (validateProfile(platformRegistry, value).length) throw new Error('Invalid Character presentation profile');
}

// Resolve both the Character title and its discussion in the Realm that supplied the shelf.
const characterPage: FakeRoute['story'] = async ({ request }) => {
  const input: unknown = await request.json();
  if (!isRecord(input) || !isRecord(input.target) || input.target.realm !== interfaceRealmId) return;
  if (input.target.board !== undefined || input.continuation !== undefined) return;
  const { subject, view = 'overview' } = input.target;
  if (view !== 'overview' && view !== 'discussion') return;
  const locale = languageList(input.languages)[0] ?? 'en';
  const item = interfaceCharacters(locale).items.find(({ summary }) => summary.id === subject);
  if (!item) return;
  const { summary } = item;
  const { id, type } = summary;
  const { realm } = interfaceRealmHome(false);
  const { release, digest } = classicBookDefinitions;
  const context: SelectedContext = {
    id: realm.contextId,
    population: { kind: 'realm', id: realm.realmId, title: realm.title },
  };
  const template = { type, bases: release.types[type]!.bases };
  const profile: unknown = profileJson;
  checkedProfile(profile);
  const resolved = resolveView(profile, template, view);
  if (!resolved) return;
  const plan = planReads(platformRegistry, resolved.document, { subject: id, context });
  const reads: SubjectPageData['reads'] = {};
  for (const [key, read] of Object.entries(plan.reads)) {
    if (read.kind === 'subject') {
      const body: SubjectRead =
        id === communityCharacter.id
          ? {
              subject: {
                id,
                type,
                revision: 1,
                release: digest,
                context: context.id,
                resolution: {},
                labels: { en: communityCharacter.label },
                descriptions: {},
                aliases: {},
                statements: {},
                relationCounts: {},
                sourceRecords: [],
              },
              summary,
              related: {},
              account: null,
            }
          : classicSubjectRead(id, locale, context.id);
      reads[key] = { status: 200, body };
    } else if (read.kind === 'subjectThreads') {
      const character = { id, label: summary.label.value };
      const entry = request.headers.has('authorization')
        ? undefined
        : communityCurrentEntry(read.threadKind, character, read.place, 'sign-in');
      const page = communityThreadPage(read.threadKind, character, [], null, read.place, entry);
      reads[key] = {
        status: 200,
        body: {
          ...page,
          context: {
            ...page.context,
            subject: { ...page.context.subject, label: summary.label },
            place: { kind: 'realm', id: realm.realmId, title: realm.title, headRevisionId: realm.headRevisionId },
          },
        },
      };
    } else if (read.kind === 'links' || read.kind === 'collections') {
      reads[key] = { status: 200, body: { [read.kind]: [], count: { value: 0, exact: true }, next: null } };
    }
  }
  const page: SubjectPageData = {
    subject: id,
    context,
    profile: profileDigest(profile),
    template: { scope: resolved.scope, key: resolved.key },
    document: resolved.document,
    views: definedViews(profile, template),
    catalogue: { state: 'released', type, digest, definitions: release },
    reads,
  };
  return { status: 200, ...page };
};

export const routes: FakeRoute[] = [{ method: 'POST', path: '/v1/pages:read', story: characterPage }];

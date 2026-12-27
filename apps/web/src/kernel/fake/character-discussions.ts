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
import { interfaceRealmHome, interfaceRealmId, interfaceWork } from './realm-home-interface';
import { communityCharacter, communityCurrentEntry, communityThreadPage } from './subject-community';

function checkedProfile(value: unknown): asserts value is PresentationProfile {
  if (validateProfile(platformRegistry, value).length) throw new Error('Invalid Realm Subject presentation profile');
}

// The discussion and its overview must resolve the same disclosed adoption and Realm context.
const categorySubjectPage: FakeRoute['story'] = async ({ request }) => {
  const input: unknown = await request.json();
  if (!isRecord(input) || !isRecord(input.target) || input.target.realm !== interfaceRealmId) return;
  if (input.target.board !== undefined || input.continuation !== undefined) return;
  const { subject, view = 'overview' } = input.target;
  if (view !== 'overview' && view !== 'discussion') return;
  const languages = languageList(input.languages);
  const { realm, publications } = interfaceRealmHome(false, languages);
  const summary = publications.items.find(({ publication }) => publication.subjectId === subject)?.summary;
  if (!summary?.label || !realm.contextId) return;
  const { id, type, label } = summary;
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
        id === interfaceWork.id || id === communityCharacter.id
          ? {
              subject: {
                id,
                type,
                revision: 1,
                release: digest,
                context: context.id,
                resolution: {},
                labels: id === interfaceWork.id ? interfaceWork.labels : { [label.language]: label.value },
                descriptions: id === interfaceWork.id ? interfaceWork.descriptions : {},
                aliases: {},
                statements: {},
                relationCounts: {},
                sourceRecords: [],
              },
              summary,
              related: {},
              account: null,
            }
          : classicSubjectRead(id, label.language, context.id);
      reads[key] = { status: 200, body };
    } else if (read.kind === 'subjectThreads') {
      const target = { id, label: label.value };
      const entry = request.headers.has('authorization')
        ? undefined
        : communityCurrentEntry(read.threadKind, target, read.place, 'sign-in');
      const page = communityThreadPage(read.threadKind, target, [], null, read.place, entry);
      reads[key] = {
        status: 200,
        body: {
          ...page,
          context: {
            ...page.context,
            subject: { ...page.context.subject, label },
            place: {
              kind: 'realm',
              id: realm.realmId,
              title: realm.title,
              headRevisionId: realm.headRevisionId,
              visibility: realm.visibility,
            },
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

export const routes: FakeRoute[] = [{ method: 'POST', path: '/v1/pages:read', story: categorySubjectPage }];

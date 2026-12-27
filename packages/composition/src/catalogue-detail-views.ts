// SPDX-License-Identifier: Apache-2.0
import { definedViews, resolveView, type PresentationProfile, type ResolvedTemplate } from './profile.ts';
import type { CompositionDocument } from './registry.ts';
import { VIEWS, type View } from './views.ts';

type CatalogueDetailView = 'gallery' | 'requirements' | 'releases';
type CatalogueDetailRelease = {
  types: Record<string, { bases: readonly string[]; properties: readonly string[] }>;
  properties?: Record<string, { relation?: { group: string }; targets?: readonly string[] }>;
};

const gameRelease = 'wd:Q20631656';

function readSubject(
  view: CatalogueDetailView,
  catalogueReads: CompositionDocument['content'] = [],
): CompositionDocument {
  return {
    root: { props: {} },
    content: [{ type: 'SubjectHeader', props: { id: `catalogue-${view}-subject` } }, ...catalogueReads],
  };
}

function detailDocuments(release: CatalogueDetailRelease | undefined, type: string) {
  const documents: Partial<Record<CatalogueDetailView, CompositionDocument>> = {};
  const definition = release?.types[type];
  if (!definition) return documents;
  const { bases, properties } = definition;
  if (['rezics:galleryImage', 'rezics:galleryVideo', 'rezics:galleryArtwork'].some((id) => properties.includes(id))) {
    documents.gallery = readSubject('gallery');
  }
  const gameReleaseProperties = release?.types[gameRelease]?.properties ?? [];
  if (
    gameReleaseProperties.includes('rezics:gameMinimumSystemRequirements') &&
    gameReleaseProperties.includes('rezics:gameRecommendedSystemRequirements')
  ) {
    if (type === gameRelease) documents.requirements = readSubject('requirements');
    else if (type === 'schema:VideoGame' || type === 'wd:Q209163' || bases.includes('schema:VideoGame')) {
      documents.requirements = readSubject('requirements', [
        {
          type: 'RelationGroups',
          props: {
            id: 'requirements-releases',
            property: 'schema:exampleOfWork',
            type: gameRelease,
            limit: 12,
            paged: true,
          },
        },
      ]);
    }
  }
  if (
    type === 'schema:SoftwareApplication' &&
    properties.includes('rezics:currentSoftwareRelease') &&
    release?.types['rezics:SoftwareRelease']?.properties.includes('rezics:releaseOfSoftware')
  ) {
    documents.releases = readSubject('releases', [
      {
        type: 'RelationGroups',
        props: {
          id: 'software-releases',
          property: 'rezics:releaseOfSoftware',
          type: 'rezics:SoftwareRelease',
          limit: 12,
          paged: true,
        },
      },
    ]);
  }
  return documents;
}

/** Inherited previews and their full lists must agree on the targets of an inverse membership. */
function baseMembershipLists(document: CompositionDocument, release: CatalogueDetailRelease, subjectType: string) {
  const ancestry = new Set([subjectType]);
  for (const id of ancestry) for (const base of release.types[id]?.bases ?? []) ancestry.add(base);
  const content = document.content.filter(({ type, props }) => {
    if (type !== 'SubjectList' || typeof props.property !== 'string') return true;
    const property = release.properties?.[props.property];
    // Missing descriptors and failed reads retain their ordinary recovery paths.
    if (property?.relation?.group !== 'membership' || !property.targets?.length) return true;
    return property.targets.some((target) => ancestry.has(target));
  });
  return content.length === document.content.length ? document : { ...document, content };
}

/** The built-in views follow the selected definition release. Published presentation overrides still resolve first. */
export function resolveCatalogueSubjectView(
  profile: PresentationProfile,
  release: CatalogueDetailRelease | undefined,
  type: string,
  view: View,
): { resolved: ResolvedTemplate; views: View[] } | null {
  const definition = release?.types[type];
  const target = { type, ...(definition ? { bases: definition.bases } : {}) };
  const documents = detailDocuments(release, type);
  const document = documents[view as CatalogueDetailView];
  const resolved = resolveView(profile, target, view) ?? (document ? { scope: 'type', key: type, document } : null);
  if (!resolved) return null;
  if (resolved.scope === 'base' && (view === 'overview' || view === 'contents') && definition && release?.properties)
    resolved.document = baseMembershipLists(resolved.document, release, type);
  const configured = definedViews(profile, target);
  return { resolved, views: VIEWS.filter((name) => configured.includes(name) || Object.hasOwn(documents, name)) };
}

export function isCatalogueDetailViewDocument(document: CompositionDocument, view: CatalogueDetailView): boolean {
  const identity = document.content[0];
  return identity?.type === 'SubjectHeader' && identity.props.id === `catalogue-${view}-subject`;
}

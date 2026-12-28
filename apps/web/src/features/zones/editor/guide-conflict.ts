import type { ZonePage } from '@rezics/composition';
import { replaceEqualDeep } from '@tanstack/react-query';
import type { EditorState, ZoneConfigureInput } from './model';
import { isSimpleSite } from './simple-page';

export type PageSource = 'draft' | 'latest';
type ChangedPage = {
  base: ZonePage;
  draft: ZonePage;
  latest: ZonePage;
  source: PageSource | 'same' | 'choose';
};

export type GuideReview = {
  revision: string;
  pages: ChangedPage[];
};

function equal(a: unknown, b: unknown) {
  return replaceEqualDeep(a, b) === a;
}

// Preserve ordered identities, paths, aliases, continuation targets and all non-text properties.
function structure({ configuration, mounts }: ZoneConfigureInput) {
  return {
    ...configuration,
    mounts,
    pages: configuration.pages.map(({ document, ...page }) => ({
      ...page,
      document: {
        ...document,
        content: document.content.map((node) =>
          node.type === 'Heading' || node.type === 'Text' ? { ...node, props: { ...node.props, text: null } } : node,
        ),
      },
    })),
  };
}

/** Only text edits on stable pages have an unambiguous whole-page interpretation. */
export function guideConflict({ saved, draft, conflict }: EditorState): GuideReview | 'manual' | undefined {
  if (!saved || !draft || conflict?.resource.kind !== 'ready' || !isSimpleSite(saved)) return;
  const latest = conflict.resource.value;
  if (
    !conflict.permissions.available ||
    !conflict.permissions.configure ||
    latest.zone.id !== saved.zone.id ||
    latest.zone.deletedAt ||
    saved.zone.deletedAt ||
    ![saved, latest].every(({ zone }) => /^[1-9][0-9]*$/.test(zone.revision)) ||
    BigInt(latest.zone.revision) <= BigInt(saved.zone.revision) ||
    (equal(saved.configuration, draft.configuration) && equal(saved.mounts, draft.mounts))
  )
    return;

  const original = structure(saved);
  const base = saved.configuration.pages;
  if (
    !isSimpleSite(draft) ||
    !isSimpleSite(latest) ||
    !equal(saved.zone.navigation, latest.zone.navigation) ||
    !equal(original, structure(latest)) ||
    !equal(original, structure(draft)) ||
    new Set(base.map(({ id }) => id)).size !== base.length ||
    base.some(({ id }) => !id)
  )
    return 'manual';

  // Ordered IDs have been checked above. A different translation is still an edit to this page.
  const pages: ChangedPage[] = [];
  for (const [index, page] of base.entries()) {
    const mine = draft.configuration.pages[index]!;
    const fresh = latest.configuration.pages[index]!;
    const local = !equal(page, mine);
    const remote = !equal(page, fresh);
    if (!local && !remote) continue;
    pages.push({
      base: page,
      draft: mine,
      latest: fresh,
      source: !local ? 'latest' : !remote ? 'draft' : equal(mine, fresh) ? 'same' : 'choose',
    });
  }
  if (pages.some(({ source }) => source !== 'draft')) return { revision: saved.zone.revision, pages };
}

export function reviewedDraft(
  state: EditorState,
  choices: ReadonlyMap<string, PageSource>,
): ZoneConfigureInput | undefined {
  const review = guideConflict(state);
  if (!review || review === 'manual' || state.conflict?.resource.kind !== 'ready') return;
  const { configuration, mounts } = state.conflict.resource.value;
  const selected = new Map<string, ZonePage>();
  for (const { base, draft, source } of review.pages) {
    const pick = source === 'choose' ? choices.get(base.id) : source;
    if (pick === 'draft') selected.set(base.id, draft);
    else if (pick !== 'latest' && pick !== 'same') return;
  }
  const pages = configuration.pages.map((page) => selected.get(page.id) ?? page);
  return structuredClone({ configuration: { ...configuration, pages }, mounts });
}

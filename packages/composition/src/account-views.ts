// SPDX-License-Identifier: Apache-2.0
import {
  definedViews,
  resolveView,
  type PresentationProfile,
  type ResolvedTemplate,
  type TemplateTarget,
} from './profile.ts';
import { walkNodes } from './reads.ts';
import { platformRegistry, type CompositionDocument, type PageContext } from './registry.ts';
import type { View } from './views.ts';

type AccountPage = { account: NonNullable<PageContext['account']>; subject: string | null };

/** A custom Details view can contain static text or account content, even without catalogue facts. */
function hasUnlinkedDetails(document: CompositionDocument, page: AccountPage) {
  for (const node of walkNodes(platformRegistry, document)) {
    const component = platformRegistry.components.find(({ type }) => type === node.type)!;
    // Containers need content. RatingSummary relies on the Subject without declaring a read.
    if (component.slots.length || node.type === 'RatingSummary') continue;
    if (!component.read || component.read(node.props, page)) return true;
  }
  return false;
}

/** Resolve the selected account template and its destinations against the same public identity. */
export function resolveAccountView(
  profile: PresentationProfile,
  target: TemplateTarget,
  view: View,
  page: AccountPage,
): { resolved: ResolvedTemplate; views: View[] } | null {
  const resolved = resolveView(profile, target, view);
  if (!resolved) return null;
  const views = definedViews(profile, target);
  if (page.subject === null && views.includes('details')) {
    const details = view === 'details' ? resolved : resolveView(profile, target, 'details')!;
    if (!hasUnlinkedDetails(details.document, page)) {
      if (view === 'details') return null;
      return { resolved, views: views.filter((name) => name !== 'details') };
    }
  }
  return { resolved, views };
}

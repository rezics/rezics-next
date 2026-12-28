import type { Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { productIcons } from '../shell/product-icons';
import { productName, productPaths } from '../shell/product-navigation';
import { matchingProducts } from './find';
import { shortcutLimit } from './shortcut-store';
import { taskSections } from './tasks';

type Target = ReturnType<typeof taskSections>[number]['rows'][number];

export function shortcutTargets(locale: Locale, matches?: Parameters<typeof taskSections>[1]) {
  const accepts = matches ?? (() => true);
  const starts: Target[] = matchingProducts(locale, accepts, !!matches).map(({ product: id }) => ({
    path: productPaths[id],
    address: productPaths[id],
    label: productName(id, locale),
    Icon: productIcons[id],
    privateAction: id !== 'dialogue' && isSignedInPath(productPaths[id]),
  }));
  const tasks = taskSections(locale, accepts).flatMap(({ rows }) => rows);
  return [...starts, ...tasks];
}

// Only the current directory supplies links, query parameters and labels.
export function resolveShortcuts(locale: Locale, selection: string[]) {
  if (!selection.length) return [];
  const entries = new Map(shortcutTargets(locale).map((target) => [target.address, target]));
  return selection.flatMap((key) => entries.get(key) ?? []).slice(0, shortcutLimit);
}

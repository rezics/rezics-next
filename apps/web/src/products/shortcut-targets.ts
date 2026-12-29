import type { Locale } from '../paraglide/runtime.js';
import { isSignedInPath } from '../session/guard';
import { productIcons } from '../shell/product-icons';
import { productName, productPaths } from '../shell/product-navigation';
import { shortcutLimit } from './shortcut-store';
import { directoryChoices, type DirectoryTask } from './tasks';

export function shortcutNeedsSignIn({ privateAction, path }: DirectoryTask) {
  return privateAction ?? isSignedInPath(path);
}

export function shortcutTargets(locale: Locale, query = '') {
  const { products, sections, tasksFirst } = directoryChoices(locale, query);
  const starts: DirectoryTask[] = products.map(({ product: id, heading }) => ({
    ...(heading && { next: heading }),
    path: productPaths[id],
    address: productPaths[id],
    label: productName(id, locale),
    Icon: productIcons[id],
    privateAction: id !== 'dialogue' && isSignedInPath(productPaths[id]),
  }));
  const tasks = sections.flatMap(({ rows }) => rows);
  return tasksFirst ? [...tasks, ...starts] : [...starts, ...tasks];
}

// Only the current directory supplies links, query parameters and labels.
export function resolveShortcuts(locale: Locale, selection: string[]) {
  if (!selection.length) return [];
  const entries = new Map(shortcutTargets(locale).map((target) => [target.address, target]));
  return selection.flatMap((key) => entries.get(key) ?? []).slice(0, shortcutLimit);
}

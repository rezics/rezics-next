import { platformRegistry, walkStructuralContent, type ZoneConfiguration } from '@rezics/composition';
import { ProblemError } from '../http/problem-error.ts';
import { pointerIsCovered, purgeIntent } from './cleanup-intent.ts';
import type { ZoneDuplicateInput } from './contract.ts';
import type { ZoneHead } from './resource-head.ts';

const staticComponents = new Set(['Stack', 'Section', 'Columns', 'Heading', 'Text', 'Slot']);

/** Copy the closed static-layout projection from an authorized, locked current Zone. */
export function duplicateLayout(row: ZoneHead, naming: ZoneDuplicateInput): ZoneConfiguration {
  const configuration = row.configuration;
  if (row.writeFenced || purgeIntent(row) || !configuration || pointerIsCovered(row, '/pages'))
    throw new ProblemError('conflict');
  for (const { document } of configuration.pages) {
    for (const node of walkStructuralContent(platformRegistry, document.content)) {
      if (!staticComponents.has(node.type)) throw new ProblemError('conflict');
    }
  }
  return {
    labels: naming.labels,
    primaryLanguage: naming.primaryLanguage,
    pages: configuration.pages,
    scope: [],
    ...(configuration.sidebar && !pointerIsCovered(row, '/sidebar') ? { sidebar: true } : {}),
    ...(configuration.headerMode && !pointerIsCovered(row, '/headerMode')
      ? { headerMode: configuration.headerMode }
      : {}),
  };
}

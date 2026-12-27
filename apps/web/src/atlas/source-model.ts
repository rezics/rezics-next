import { subjectExtension, type DocumentNode, type SubjectMap } from '@rezics/document';
import { isAtlasSource, type AtlasSheet, type AtlasSource, type AtlasWindow } from '@rezics/document/atlas';
import { exactRevisionHref } from '../threads/exact-revision-href';
import { initialLayers, linkedMapView, markerHref } from '../threads/subject-boards/map-reading';
import { concealed } from './embed-model';
import type { DocumentImagePresentation } from '../threads/document-media';

export type AtlasPost = Pick<AtlasSource, 'postId' | 'revisionId'>;
export type AtlasDrawing = { source: AtlasSource; map: SubjectMap; image: DocumentImagePresentation | null };

// A Post identifies the marker by its original position, never by its position in a filtered sheet.
export function sourcePath(
  { source, map }: AtlasDrawing,
  path: readonly AtlasSheet[],
  marker: string | undefined,
  locale: string,
  event?: AtlasWindow,
) {
  const sheet = path.at(-1);
  if (marker && sheet && !path.some(concealed) && (!event || !concealed(event))) {
    const binding = sheet.bindings.find((item) => item.marker === marker);
    const position = map.markers.findIndex((item) => item.key === marker);
    const selected = map.markers[position];
    if (selected && (!binding || !concealed(binding)) && initialLayers(map).has(selected.layer))
      return markerHref(source, position + 1, locale);
  }
  return exactRevisionHref(source, locale);
}

export function sheetChoices(maps: AtlasDrawing[], hash?: string) {
  return maps.flatMap(({ source, map }, index) => {
    const position = hash ? linkedMapView(source, map, hash) : undefined;
    if (hash && !position) return [];
    const target = position && map.markers.find((item) => item.key === position.selection);
    const marker = target && position?.layers.has(target.layer) ? target : undefined;
    return [{ source, map, index, marker, hidden: !!target && !marker }];
  });
}

/** Only the selected native block owns the geometry. Never recurse through a referenced atlas. */
export function mapBlocks(doc: DocumentNode, post: AtlasPost, occurrenceId?: string) {
  const found: Omit<AtlasDrawing, 'image'>[] = [];
  const stack = [doc];
  while (stack.length) {
    const node = stack.pop()!;
    if (node.attrs?.conceal === true || node.marks?.some((m) => m.type === 'spoiler')) continue;
    if (node.type === 'extensionBlock') {
      const source = { postId: post.postId, revisionId: post.revisionId, occurrenceId: node.attrs?.id };
      if (occurrenceId !== undefined && source.occurrenceId !== occurrenceId) continue;
      const map = subjectExtension(node);
      if (map && 'markers' in map && isAtlasSource(source)) found.push({ source, map });
      continue;
    }
    if (node.content) for (let i = node.content.length - 1; i >= 0; i--) stack.push(node.content[i]!);
  }
  return found;
}

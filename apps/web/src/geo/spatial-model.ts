import * as v from 'valibot';
import { siteLink } from '../paths/site-link';
import { postFromLink } from '../threads/post-link';

const spatialIdPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const spatialId = new RegExp(`^${spatialIdPattern}$`);
const id = v.pipe(v.string(), v.regex(spatialId));
const sourceKind = v.picklist(['post', 'discussion']);
const cursor = v.pipe(v.string(), v.minLength(1), v.maxLength(4096));

export type SpatialAnnotationSearch = {
  frameId?: string;
  sourceKind?: v.InferOutput<typeof sourceKind>;
  postId?: string;
  cursor?: string;
};

export function annotationTarget(input: string, filter: 'frame' | 'post' | 'discussion', origin: string) {
  const value = input.trim();
  if (spatialId.test(value.toLowerCase())) return value.toLowerCase();
  const link = siteLink(value, origin);
  if (!link) return;
  if (link.parts.join('/') !== 'geo/annotations') return filter === 'frame' ? undefined : postFromLink(value, origin);
  for (const key of ['frameId', 'postId', 'sourceKind']) if (link.search.getAll(key).length > 1) return;
  const search = spatialAnnotationSearch(Object.fromEntries(link.search));
  return filter === 'frame' ? search.frameId : search.sourceKind === filter ? search.postId : undefined;
}

/** An address searches exactly one bounded native population. */
export function spatialAnnotationSearch(value: Record<string, unknown>): SpatialAnnotationSearch {
  const continuation = v.safeParse(cursor, value.cursor);
  const next = continuation.success ? { cursor: continuation.output } : {};
  const frame = v.safeParse(id, value.frameId);
  if (frame.success && value.sourceKind === undefined && value.postId === undefined)
    return { frameId: frame.output, ...next };
  const kind = v.safeParse(sourceKind, value.sourceKind);
  const post = v.safeParse(id, value.postId);
  if (value.frameId === undefined && kind.success && post.success)
    return { sourceKind: kind.output, postId: post.output, ...next };
  return {};
}

const spatialAnnotation = v.object({
  binding: v.object({ id, versionId: id }),
  frame: v.object({
    scope: v.picklist(['public', 'realm', 'private']),
    definition: v.object({ kind: v.picklist(['earth', 'cartesian']) }),
  }),
  anchor: v.object({ description: v.string() }),
  source: v.object({
    kind: sourceKind,
    threadId: id,
    postId: id,
    revisionId: id,
    label: v.nullable(v.string()),
  }),
});

export const spatialAnnotationPage = v.object({
  items: v.pipe(v.array(spatialAnnotation), v.maxLength(20)),
  next: v.nullable(cursor),
});

export type SpatialAnnotation = v.InferOutput<typeof spatialAnnotation>;
export type SpatialAnnotationPage = v.InferOutput<typeof spatialAnnotationPage>;
export type SpatialAnnotationsLoad =
  | { kind: 'loading' | 'denied' | 'unavailable' }
  | { kind: 'ready'; viewer: string; csrfToken: string | null; page: SpatialAnnotationPage | null };

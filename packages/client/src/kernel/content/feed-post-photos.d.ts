import type { DocumentMediaPage } from './media-presentation.ts';
import type { PostEntry } from './reads.ts';
export type FeedPhotoRead = (ids: readonly string[]) => Promise<DocumentMediaPage>;
/** Read each eligible attachment once, keeping captioned images in visible document order. */
export declare function readFeedPostPhotos(posts: Iterable<PostEntry | null | undefined>, read: FeedPhotoRead): Promise<Map<string, readonly Readonly<{
    image: import("./media-presentation.ts").DocumentImagePresentation;
    alt: string;
}>[]>>;

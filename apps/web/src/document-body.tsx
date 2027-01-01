import type { VideoPostOccurrence } from '@rezics/definitions/video';
import type { DocumentVideoOccurrence } from '@rezics/editor/reader';
import { useMemo, type ComponentProps } from 'react';
import { LocalizedDocumentBody } from './editor/localized-document-body';
import { getLocale } from './paraglide/runtime.js';
import { VideoCitation } from './video/document-reader';

export type { DocumentMentions } from '@rezics/editor/reader';

/** A live Post must supply the exact reading. Other published documents cite the work independently. */
export type LinkedVideos = boolean | Omit<VideoPostOccurrence, 'nodeId'>;

export function useVideoCitations(linkedVideos: LinkedVideos | undefined, locale: string = getLocale()) {
  return useMemo(() => {
    if (!linkedVideos) return undefined;
    return ({ reference, id }: DocumentVideoOccurrence) => {
      const post = linkedVideos === true ? undefined : { ...linkedVideos, nodeId: id };
      return <VideoCitation key={JSON.stringify(post)} reference={reference} locale={locale} post={post} />;
    };
  }, [linkedVideos, locale]);
}

export function DocumentBody({
  locale = getLocale(),
  linkedVideos,
  ...props
}: ComponentProps<typeof LocalizedDocumentBody> & { linkedVideos?: LinkedVideos }) {
  const renderVideo = useVideoCitations(linkedVideos, locale);
  return <LocalizedDocumentBody {...(renderVideo ? { renderVideo } : {})} {...props} locale={locale} />;
}

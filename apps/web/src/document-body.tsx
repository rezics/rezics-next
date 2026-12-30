import type { VideoPostOccurrence } from '@rezics/definitions/video';
import type { DocumentVideoOccurrence } from '@rezics/editor/reader';
import type { ComponentProps } from 'react';
import { LocalizedDocumentBody } from './editor/localized-document-body';
import { getLocale } from './paraglide/runtime.js';
import { VideoCitation } from './video/document-reader';

export type { DocumentMentions } from '@rezics/editor/reader';

/** A live Post must supply the exact reading. Other published documents cite the work independently. */
export type LinkedVideos = boolean | Omit<VideoPostOccurrence, 'nodeId'>;

export function DocumentBody({
  locale = getLocale(),
  linkedVideos,
  ...props
}: ComponentProps<typeof LocalizedDocumentBody> & { linkedVideos?: LinkedVideos }) {
  return (
    <LocalizedDocumentBody
      {...(linkedVideos
        ? {
            renderVideo: ({ reference, id }: DocumentVideoOccurrence) => {
              const post = linkedVideos === true ? undefined : { ...linkedVideos, nodeId: id };
              return <VideoCitation key={JSON.stringify(post)} reference={reference} locale={locale} post={post} />;
            },
          }
        : {})}
      {...props}
      locale={locale}
    />
  );
}

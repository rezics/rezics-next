import { DocumentBody } from '@rezics/editor/reader';
import type { ComponentProps } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { localizedMediaLabels } from './media-labels';

/** Device drafts share the reader's labels without loading online citation or session code. */
export function LocalizedDocumentBody({ locale = getLocale(), labels, ...props }: ComponentProps<typeof DocumentBody>) {
  const options = { locale: locale as never };
  const media = localizedMediaLabels(locale);
  return (
    <DocumentBody
      allowRehide
      {...props}
      locale={locale}
      labels={{
        revealSpoiler: m.thread_reveal_spoiler({}, options),
        hideSpoiler: m.document_hide_spoiler({}, options),
        taskStatus: m.document_task_status({}, options),
        embeddedComponent: m.document_embedded_component({}, options),
        imageUnavailable: m.content_edition_image_unavailable({}, options),
        mediaUnavailable: media.mediaUnavailable,
        revealImage: media.revealImage,
        goToFootnote: m.document_go_to_footnote({}, options),
        footnote: m.document_footnote({}, options),
        footnotes: m.document_footnotes({}, options),
        ...labels,
      }}
    />
  );
}

import { useSynopsisFootnotes } from './synopsis-footnotes';
import { checkDocument, type DocumentSnapshot } from '@rezics/document';
import { ReadingDisclosureScope } from '@rezics/ui/cover';
import { useContext, type ReactNode } from 'react';
import { DocumentBody } from '../../document-body';
import type { ValueLabels } from './values';

/** A document value is the document itself, set as prose; a malformed one is not presentable. */
export function readableDocument(value: unknown): DocumentSnapshot | undefined {
  return checkDocument(value) ? value : undefined;
}

export function DocumentValue({
  document,
  lang,
  locale,
  labels,
  footerNotes,
  renderTextBlockEnd,
  fullWidth = false,
}: {
  document: DocumentSnapshot;
  lang: string | undefined;
  /** Reader-interface locale for embedded controls; authored `lang` stays the document language. */
  locale?: string;
  labels: ValueLabels;
  footerNotes?: boolean;
  renderTextBlockEnd?: (blockId: string) => ReactNode;
  fullWidth?: boolean;
}) {
  const navigation = useSynopsisFootnotes(locale ?? 'en');
  const disclosure = useContext(ReadingDisclosureScope);
  return (
    <div lang={lang} className={fullWidth ? undefined : 'max-w-prose'}>
      <DocumentBody
        key={disclosure}
        className={fullWidth ? 'max-w-none' : ''}
        document={document}
        {...(renderTextBlockEnd ? { renderTextBlockEnd } : {})}
        {...(footerNotes ? { footnoteNavigation: navigation } : {})}
        {...(locale === undefined ? {} : { locale })}
        labels={{ revealSpoiler: labels.documentSpoiler }}
      />
    </div>
  );
}

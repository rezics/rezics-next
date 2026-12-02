import { useState } from 'react';
import type { SelectedContext } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { baseLocale } from '../../../paraglide/runtime.js';
import { browserPublicOrigin } from '../../../shell/origin';
import { languageName } from '../../../subject/language';
import { editionCitation, type EditionCitationInput } from './edition-citation';
import { literaryGrain } from './model';
import { literaryAddress } from './navigation';

export function EditionCitationExport({
  routeLabel,
  context,
  realm,
  ...reading
}: EditionCitationInput & {
  routeLabel: string;
  context: SelectedContext | null | undefined;
  realm: string | undefined;
}) {
  const [status, setStatus] = useState<'copied' | 'copy-failed' | 'download-failed' | null>(null);
  const { subject, locale } = reading;
  if (context && context.id !== subject.context) return null;
  const citation = editionCitation(reading);
  if (!citation) return null;
  const isEdition = literaryGrain(subject.type, reading.definitions) === 'edition';
  const languages = [...new Set(citation.custom.rezics.languageEvidence?.map(({ tag }) => tag))].sort();
  const showLanguages = languages.length > 0 && (languages.length > 1 || languages[0] !== citation.language);

  const serializeCitation = () => {
    const href = literaryAddress({
      id: subject.id,
      label: isEdition ? (citation.title ?? '') : routeLabel,
      locale: isEdition ? baseLocale : locale,
      view: 'overview',
      context,
      realm,
    });
    const url = new URL(href, browserPublicOrigin());
    url.hash = '';
    return JSON.stringify([{ ...citation, URL: url.href }], null, 2);
  };

  const copy = async () => {
    setStatus(null);
    try {
      await navigator.clipboard.writeText(serializeCitation());
      setStatus('copied');
    } catch {
      setStatus('copy-failed');
    }
  };

  const download = () => {
    setStatus(null);
    try {
      const file = new Blob([serializeCitation(), '\n'], { type: 'application/json' });
      const link = document.createElement('a');
      const objectUrl = URL.createObjectURL(file);
      try {
        link.href = objectUrl;
        link.download = `rezics-${subject.id}.csl.json`;
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      }
    } catch {
      setStatus('download-failed');
    }
  };

  const options = { locale: locale as never };
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-2">
        {isEdition && (
          <Button type="button" size="sm" variant="outline" onClick={copy}>
            {m.literary_reader_citation_copy_zotero({}, options)}
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" onClick={download}>
          {m.literary_reader_citation_download({}, options)}
        </Button>
      </div>
      {showLanguages && (
        <dl className="flex flex-wrap gap-x-2 text-sm text-muted-foreground">
          <dt>{m.subject_book_language({}, options)}</dt>
          <dd>
            {new Intl.ListFormat(locale).format(
              languages.map((tag) => {
                const name = languageName(tag, locale);
                return name ? `${name} (${tag})` : tag;
              }),
            )}
          </dd>
        </dl>
      )}
      <div role="status" className="text-sm text-muted-foreground">
        {status === 'copied' && m.literary_reader_citation_copied_zotero({}, options)}
        {status === 'copy-failed' && m.literary_reader_citation_copy_failed({}, options)}
        {status === 'download-failed' && m.literary_reader_citation_download_failed({}, options)}
      </div>
    </div>
  );
}

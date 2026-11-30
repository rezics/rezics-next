import { useState } from 'react';
import type { SelectedContext } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { browserPublicOrigin } from '../../../shell/origin';
import { editionCitation, type EditionCitationInput } from './edition-citation';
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
  const [failed, setFailed] = useState(false);
  const { subject, locale } = reading;
  if (context && context.id !== subject.context) return null;
  const citation = editionCitation(reading);
  if (!citation) return null;

  const download = () => {
    setFailed(false);
    try {
      const href = literaryAddress({ id: subject.id, label: routeLabel, locale, view: 'overview', context, realm });
      const url = new URL(href, browserPublicOrigin());
      url.hash = '';
      const json = JSON.stringify([{ ...citation, URL: url.href }], null, 2);
      const file = new Blob([json, '\n'], { type: 'application/json' });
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
      setFailed(true);
    }
  };

  const options = { locale: locale as never };
  return (
    <div className="space-y-1">
      <Button type="button" size="sm" variant="outline" onClick={download}>
        {m.literary_reader_citation_download({}, options)}
      </Button>
      {failed && (
        <p role="status" className="text-sm text-muted-foreground">
          {m.literary_reader_citation_download_failed({}, options)}
        </p>
      )}
    </div>
  );
}

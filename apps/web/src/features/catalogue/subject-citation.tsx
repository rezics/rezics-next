import type { SelectedContext } from '@rezics/composition';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { useState } from 'react';
import type { Locale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { browserPublicOrigin } from '../../shell/origin';
import { citationDetails, citationIdentity } from './cite/source';
import { formatCitation, validLocation, type CitationIdentity } from './cite/format';
import { CitationPreview, LocationField } from './cite/preview';
import { editionCitation, type EditionCitationInput } from './literary-reader/edition-citation';
import { EditionCitationExport } from './literary-reader/edition-citation-export';
import { literaryGrain } from './literary-reader/model';

type Reading = EditionCitationInput & {
  routeLabel: string;
  context: SelectedContext | null | undefined;
  realm: string | undefined;
  publicSource: object | undefined;
  admission: string | undefined;
};

/** Only the anonymous Global page can supply a portable entry. Machine exports retain their existing scope. */
export function SubjectCitations(props: Reading) {
  const { subject, definitions, locale, context, realm, routeLabel, publicSource, reader, admission } = props;
  // A fresh reading can withdraw a credit without changing the Subject's revision.
  const [visit, setVisit] = useState({ publicSource, admission, generation: 0 });
  if (visit.publicSource !== publicSource || visit.admission !== admission) {
    setVisit({ publicSource, admission, generation: visit.generation + 1 });
  }
  if (context && context.id !== subject.context) return null;
  const item = editionCitation(props);
  const isEdition = !!item && literaryGrain(subject.type, definitions) === 'edition';
  const source = publicSource && citationIdentity(props, item);
  return (
    <>
      {source && (
        <CitationDisclosure
          key={JSON.stringify([visit.generation, reader.spoilerLevel, reader.suitability])}
          source={source}
          details={() => citationDetails(props, item)}
          locale={locale as Locale}
        />
      )}
      {item && <EditionCitationExport {...{ citation: item, isEdition, locale, context, realm, routeLabel }} />}
    </>
  );
}

function CitationDisclosure({
  source,
  details,
  locale,
}: {
  source: CitationIdentity;
  details: () => string | null;
  locale: Locale;
}) {
  const o = { locale };
  const [preview, setPreview] = useState<{ origin: string; details: string | null } | null>();
  const [location, setLocation] = useState('');
  const value = preview && formatCitation({ ...source, details: preview.details }, location, locale, preview.origin);
  return (
    <NativeDisclosure
      label={m.subject_citation_open({}, o)}
      className="max-w-2xl"
      onToggle={(event) => {
        if (!event.currentTarget.open || preview) return;
        try {
          setPreview({ origin: browserPublicOrigin(), details: details() });
        } catch {
          setPreview(null);
        }
      }}
    >
      <div className="grid min-w-0 gap-3">
        <LocationField locale={locale} location={location} onChange={setLocation} />
        {value ? (
          <CitationPreview {...value} locale={locale} />
        ) : (
          preview !== undefined &&
          validLocation(location) && <p role="alert">{m.subject_citation_unavailable({}, o)}</p>
        )}
        <a
          className="ui-touch-target w-fit text-sm font-medium underline underline-offset-4"
          href={`/${locale}/cite?source=${source.id}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {m.cite_open_source({}, o)}
          <span className="sr-only"> · {m.catalogue_context_new_tab({}, o)}</span>
        </a>
      </div>
    </NativeDisclosure>
  );
}

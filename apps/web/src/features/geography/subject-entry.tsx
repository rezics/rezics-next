import { Link } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { useEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { useGeoAdmission } from './admission';

type SubjectGeographyEntryProps = {
  subjectId: string;
  locale: string;
  zone?: string | undefined;
};

type AdmittedGeoReader = Extract<ReturnType<typeof useGeoAdmission>, { state: 'ready' }>;

function AdmittedSubjectGeographyEntry({
  subjectId,
  locale,
  zone,
  reader,
}: SubjectGeographyEntryProps & { reader: AdmittedGeoReader }) {
  const [located, setLocated] = useState(false);
  const { subject: expectedReader, isCurrent } = reader;

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    void (async () => {
      try {
        const { readGeoSubject } = await import('./transport');
        if (signal.aborted || !isCurrent()) return;
        const available = await readGeoSubject(
          { subjectId, locale, expectedReader, ...(zone ? { zone } : {}) },
          signal,
        );
        if (!signal.aborted && isCurrent()) setLocated(available);
      } catch {
        // Geographic availability is independent of the admitted Subject page.
      }
    })();
    return () => request.abort();
  }, [expectedReader, isCurrent, locale, subjectId, zone]);

  if (!located || !isCurrent()) return null;
  return (
    <Link
      data-slot="subject-geography-entry"
      to="/geography"
      search={{ subject: subjectId, ...(zone ? { zone } : {}) }}
      className={buttonVariants({ variant: 'outline', size: 'sm', className: 'ui-control-sm self-start' })}
      preload={false}
      onClick={(event) => {
        if (!isCurrent()) event.preventDefault();
      }}
    >
      {m.geography_view_map({}, { locale: locale as never })}
    </Link>
  );
}

/** Only a current viewer and an adopted placement for this exact visit can show the map link. */
export function SubjectGeographyEntry(props: SubjectGeographyEntryProps) {
  // A passive link in Subject tools must not restart the viewer observation behind the open review list.
  // Its exact placement and the map destination each require their own native admission.
  const reader = useGeoAdmission('geo_read', 'shared');
  if (reader.state !== 'ready') return null;
  return (
    <AdmittedSubjectGeographyEntry
      key={JSON.stringify([reader.subject, reader.revision, props.subjectId, props.zone, props.locale])}
      {...props}
      reader={reader}
    />
  );
}

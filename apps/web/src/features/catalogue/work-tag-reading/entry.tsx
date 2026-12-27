import { useMemo, useRef } from 'react';
import type { WorkTagReadingProps } from '../../pages/semantic-render-port';
import { contextHref } from '../../pages/context-navigation';
import { pageText } from '../../pages/shared';
import { RealmBookLabels } from '../realm-book-labels/entry';
import { subjectVisitReturn, workTagReturn, workTagReturnHref } from '../../pages/subject-visit-navigation';
import { projectWorkTags } from './model';
import { WorkTagReadingView } from './view';

export function WorkTagReading({
  subject,
  related,
  definitions,
  locale,
  spoilerThreshold,
  currentHref,
  previewHref,
  classification,
  standalone,
  assessment,
  realm,
}: WorkTagReadingProps) {
  const model = useMemo(
    () => projectWorkTags({ subject, related, definitions, locale, spoilerThreshold, currentHref, realm }),
    [subject, related, definitions, locale, spoilerThreshold, currentHref, realm],
  );
  const visit = useRef({ href: currentHref, source: model.sourceKey, consumed: false });
  if (visit.current.href !== currentHref)
    visit.current = { href: currentHref, source: model.sourceKey, consumed: false };
  else if (visit.current.source !== model.sourceKey) visit.current.consumed = true;
  const fallbackHref = realm ? contextHref(model.workHref, realm) : model.workHref;
  const accepted = subjectVisitReturn(currentHref, locale);
  const address = accepted ? new URL(accepted, 'https://rezics.invalid') : undefined;
  const selection = address ? workTagReturn(address.hash) : undefined;
  const returning =
    !visit.current.consumed &&
    address?.pathname.split('/')[3] === subject.id &&
    (address.searchParams.get('realm') ?? undefined) === realm &&
    (address.hash === '#work-tags' || selection !== undefined);
  const returnIntent = returning
    ? {
        selection,
        consume: () => {
          visit.current.consumed = true;
        },
      }
    : undefined;
  return (
    <WorkTagReadingView
      key={model.sourceKey}
      model={model}
      previewHref={previewHref}
      classification={classification}
      standalone={standalone}
      assessment={assessment}
      realmLabels={
        classification && subject.type === 'schema:Book' ? (
          <RealmBookLabels book={subject.id} title={pageText(subject.labels, locale).text} />
        ) : null
      }
      related={related}
      definitions={definitions}
      locale={locale}
      spoilerThreshold={spoilerThreshold}
      returnToFor={(row) => workTagReturnHref(currentHref, fallbackHref, locale, row)}
      returnIntent={returnIntent}
    />
  );
}

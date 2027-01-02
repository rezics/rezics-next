import { useCallback, useMemo, useRef } from 'react';
import type { WorkTagReadingProps } from '../../pages/semantic-render-port';
import { contextHref } from '../../pages/context-navigation';
import type { ClassificationWindow } from '../../pages/subject-classification-window';
import { useClassificationBrowser } from '../../pages/subject-classification-browser';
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
  viewer,
  readWindow,
}: WorkTagReadingProps) {
  const summary = useMemo(
    () => projectWorkTags({ subject, related, definitions, locale, spoilerThreshold, currentHref, realm }),
    [subject, related, definitions, locale, spoilerThreshold, currentHref, realm],
  );
  const source = JSON.stringify([summary.sourceKey, viewer]);
  const visit = useRef({ href: currentHref, source, consumed: false });
  if (visit.current.href !== currentHref) visit.current = { href: currentHref, source, consumed: false };
  else if (visit.current.source !== source) visit.current.consumed = true;
  const fallbackHref = realm ? contextHref(summary.workHref, realm) : summary.workHref;
  const accepted = subjectVisitReturn(currentHref, locale);
  const address = accepted ? new URL(accepted, 'https://rezics.invalid') : undefined;
  const selection = address ? workTagReturn(address.hash) : undefined;
  const returning =
    !visit.current.consumed &&
    address?.pathname.split('/')[3] === subject.id &&
    (address.searchParams.get('realm') ?? undefined) === realm &&
    (address.hash === '#work-tags' || selection !== undefined);
  const fields = !previewHref && subject.relationCounts ? (summary.categories ?? []) : [];
  const initial =
    returning &&
    selection?.spoiler === spoilerThreshold &&
    selection.window !== undefined &&
    fields.some(({ property }) => property === selection.property)
      ? { property: selection.property, cursor: selection.window }
      : undefined;
  const windowModel = useCallback(
    (property: string, result: ClassificationWindow) =>
      projectWorkTags({
        subject: { ...subject, statements: { [property]: result.statements } },
        related: result.related,
        definitions,
        locale,
        spoilerThreshold,
        currentHref,
        realm,
      }),
    [subject, definitions, locale, spoilerThreshold, currentHref, realm],
  );
  const empty = useCallback(
    (property: string, result: ClassificationWindow) => windowModel(property, result).state === 'empty',
    [windowModel],
  );
  const browser = useClassificationBrowser({
    empty,
    subject,
    locale,
    viewer,
    realm,
    source,
    address: currentHref,
    initial,
    read: readWindow,
  });
  const { page, result } = browser;
  const model = useMemo(
    () => (page && result ? windowModel(page.property, result) : summary),
    [page, result, summary, windowModel],
  );
  const move = (action: () => void) => {
    visit.current.consumed = true;
    if (assessment) assessment.move(action);
    else action();
  };
  const returnIntent =
    returning && !browser.notice
      ? {
          selection: selection?.window === undefined || initial ? selection : undefined,
          consume: () => {
            visit.current.consumed = true;
          },
        }
      : undefined;
  return (
    <WorkTagReadingView
      key={source}
      model={model}
      chooser={browser.chooser(fields, move)}
      notice={browser.notice}
      navigation={browser.navigation(move)}
      cursor={page?.cursor}
      summary={result ? { model: summary, related } : undefined}
      previewHref={previewHref}
      classification={classification}
      standalone={standalone}
      assessment={assessment}
      realmLabels={
        classification && subject.type === 'schema:Book' ? (
          <RealmBookLabels book={subject.id} title={pageText(subject.labels, locale).text} />
        ) : null
      }
      related={result?.related ?? related}
      definitions={definitions}
      locale={locale}
      spoilerThreshold={spoilerThreshold}
      returnToFor={(row) =>
        workTagReturnHref(currentHref, fallbackHref, locale, page ? { ...row, window: page.cursor } : row)
      }
      returnIntent={returnIntent}
    />
  );
}

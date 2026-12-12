import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { renderedDocument } from './support/rendered-document';
import { m } from '../src/paraglide/messages.js';
import { OwnClassificationsWorkspace } from '../src/ratings/own-classifications/page';
import { classificationFrontier, classificationSearch } from '../src/ratings/own-classifications/inventory';
import { accountId, associationId, classificationsPage, subjectId } from './own-classification-assessments-fixture';
import { libraryNavigation } from '../src/library/navigation';
import { operationIsAdmitted } from '../src/kernel/exposure';

test('sparse continuation preserves opaque bytes and selected binding without suggesting complete history', () => {
  const address = { cursor: ' raw +/=%opaque ', selectedSubjectId: subjectId, selectedAssociationId: associationId };
  const frontier = classificationFrontier(address)!;
  expect(classificationSearch(frontier)).toEqual(address);
  const html = renderToStaticMarkup(
    <OwnClassificationsWorkspace
      state="ready"
      page={classificationsPage([], 'next raw')}
      frontier={frontier}
      locale="en"
      isCurrent={() => true}
      onRetry={async () => {}}
      onNext={() => {}}
    />,
  );
  expect(html).toContain(m.own_classifications_sparse());
  expect(html).toContain(m.own_classifications_next());
  expect(html).not.toContain(m.own_classifications_empty());
  expect(html).not.toContain(accountId);
  const contribution = libraryNavigation.find((entry) => entry.id === 'library.own-classifications')!;
  expect(contribution).toMatchObject({
    signedIn: true,
    href: '/library/classification-assessments',
    operation: 'classification_ballot.own_page',
  });
  expect(operationIsAdmitted('classification_ballot.own_page', ['personal_library'])).toBe(true);
  expect(operationIsAdmitted('classification_ballot.own_page', [])).toBe(false);
});

test('revoked, moved-home, stale and dependency-unavailable never render previous account rows', () => {
  for (const state of ['denied', 'signed-out', 'moved-home', 'stale-continuation', 'unavailable'] as const) {
    const html = renderToStaticMarkup(
      <OwnClassificationsWorkspace
        state={state}
        page={classificationsPage()}
        frontier={{ cursor: 'original', selected: null }}
        locale="en"
        isCurrent={() => true}
        onRetry={async () => {}}
        onNext={() => {}}
      />,
    );
    expect(html).not.toContain('Own-page subject');
    expect(html).not.toContain(m.own_classifications_next());
    const retry = renderedDocument(html).querySelector('button');
    if (state === 'unavailable') expect(retry?.textContent).toBe(m.own_classifications_retry());
    else expect(retry).toBeNull();
  }
});

test('sign-in returns to the exact assessment pair and cursor while stale recovery drops only the cursor', () => {
  const selected = { subjectId, associationId };
  const cursor = ' raw +/?=& ';
  const render = (state: 'signed-out' | 'stale-continuation' | 'invalid-address' | 'denied') =>
    renderToStaticMarkup(
      <OwnClassificationsWorkspace
        state={state}
        page={null}
        locale="fr"
        frontier={{ cursor, selected }}
        isCurrent={() => false}
        onRetry={async () => {}}
        onNext={() => {}}
      />,
    );
  const path = '/fr/library/classification-assessments';
  const address = (value: string | null) =>
    `${path}?${new URLSearchParams(classificationSearch({ cursor: value, selected }))}`;
  const href = (state: Parameters<typeof render>[0]) =>
    renderedDocument(render(state)).querySelector('a')?.getAttribute('href');
  expect(href('signed-out')).toBe(`/auth/sign-in?return_to=${encodeURIComponent(address(cursor))}`);
  expect(href('stale-continuation')).toBe(address(null));
  expect(href('invalid-address')).toBe(path);
  expect(render('invalid-address')).not.toContain(subjectId);
  expect(href('denied')).toBeUndefined();
});

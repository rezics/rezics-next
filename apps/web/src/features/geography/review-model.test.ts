import { expect, test } from 'bun:test';
import { proposalTarget, reviewAdoption, type GeoReviewCandidate } from './review-model';

const id = (n: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(n).padStart(12, '0');
const claim = (n: number) => 'Q1867$' + id(n);
const candidate: GeoReviewCandidate = {
  subjectId: id(1),
  candidateId: id(2),
  currentVersionId: id(3),
  snapshot: {
    citation: 'https://www.wikidata.org/wiki/Q1867',
    source: { external_id: 'Q1867', record_revision: '1000' },
    names: [{ kind: 'primary', language: 'en', value: 'Taipei' }],
    points: [{ coordinates: [121.56, 25.04], accuracyMeters: null, claimId: claim(4) }],
    parents: [
      { externalId: 'Q865', claimId: claim(5) },
      { externalId: 'Q148', claimId: claim(6) },
    ],
  },
};

function proposed() {
  const form = new FormData();
  form.set('geometry', claim(4));
  form.set('previous-source', '');
  form.set(claim(5), id(8));
  form.set(claim(6), '');
  return form;
}

test('review freezes only the offered claim and explicit mappings against the observed version', () => {
  const form = proposed();
  const selected = reviewAdoption(candidate, form);
  form.set('geometry', 'none');
  form.set('previous-source', id(9));
  expect(selected).toEqual({
    subjectId: id(1),
    candidateId: id(2),
    expectedVersionId: id(3),
    geometry: { claimId: claim(4) },
    parents: [{ subjectId: id(8), claimId: claim(5) }],
  });
  expect(reviewAdoption(candidate, form)).toMatchObject({ geometry: null, previousSourceSubjectId: id(9) });
});

test('an uninspected boundary, foreign point, self reference or duplicate parent cannot enter confirmation', () => {
  for (const [key, value] of [
    ['geometry', 'boundary'],
    ['geometry', claim(10)],
    ['geometry', ''],
    [claim(6), id(8)],
    [claim(5), id(1)],
    ['previous-source', id(1)],
    ['previous-source', 'x'],
  ] as const) {
    const form = proposed();
    form.set(key, value);
    expect(reviewAdoption(candidate, form)).toBeUndefined();
  }
});

test('a review receipt cannot substitute a different place or boundary', () => {
  const subject = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  const candidate = '0192f3a0-6c1e-7b2a-9d4e-000000000003';
  const origin = 'https://rezics.com';
  const link = '/ja/geography/review?subject=' + subject + '&candidate=' + candidate;
  const boundary = JSON.stringify({ subjectId: subject, boundaryCandidateId: candidate });
  expect(proposalTarget(link, origin)).toEqual({ subject, candidate });
  expect(proposalTarget(link, origin, candidate)).toBeUndefined();
  expect(proposalTarget(link, origin, subject, true)).toBeUndefined();
  expect(proposalTarget(boundary, origin, subject, true)).toEqual({ subject, candidate });
  expect(proposalTarget(boundary, origin, subject)).toBeUndefined();
});

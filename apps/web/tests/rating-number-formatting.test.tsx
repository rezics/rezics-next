import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { PublicRatingFigure } from '../src/features/pages/public-rating-figure';
import { RatingDistribution } from '../src/features/pages/rating-distribution';
import type { PublicFigure, RatingQuestion } from '../src/features/pages/subject-ratings';
import { GLOBAL, QUESTION } from '../src/features/pages/subject-ratings-ids';

const question: RatingQuestion = {
  id: QUESTION,
  revision: 1,
  grain: 'work',
  label: 'Rating',
  scale: { min: 0, max: 40, displayStep: 4 },
};

const headline: PublicFigure = {
  questionId: QUESTION,
  populationId: GLOBAL,
  scale: question.scale,
  count: 1203,
  state: 'ready',
  mean: 7.5,
  score: 7.5,
};

function renderWithAllocationCount(element: React.ReactNode) {
  const original = Intl.NumberFormat;
  let allocations = 0;
  try {
    Intl.NumberFormat = new Proxy(original, {
      construct(target, args) {
        allocations++;
        return Reflect.construct(target, args);
      },
    });
    const html = renderToStaticMarkup(element);
    return { html, allocations };
  } finally {
    Intl.NumberFormat = original;
  }
}

test('the public mean, max and vote count share one localized number formatter', () => {
  const { html, allocations } = renderWithAllocationCount(<PublicRatingFigure figure={headline} locale="de" />);
  expect(html).toContain('7,5');
  expect(html).toContain('1.203');
  expect(allocations).toBe(1);
});

test('the distribution keeps localized bins and a mobile-sized native disclosure while allocating one formatter', () => {
  const { html, allocations } = renderWithAllocationCount(
    <RatingDistribution
      question={question}
      headline={headline}
      locale="de"
      figure={{
        population: GLOBAL,
        count: 1203,
        mean: 30,
        histogram: [0, 1203, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        freshness: { asOf: null, updating: false },
      }}
    />,
  );
  expect(html).toContain('1.203');
  expect(html.match(/<li\b/g)).toHaveLength(11);
  expect(allocations).toBe(1);
  expect(html).toMatch(/<summary[^>]+min-h-11/);
});

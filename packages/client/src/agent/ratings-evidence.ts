import { BOOK_REVIEW_QUESTION_ID, PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { cursor, resourceId } from './community-common.ts';
import { invalid } from './library-requests.ts';
import {
  checkPrefix,
  checkQuestion,
  checkWindow,
  grain,
  pair,
  prefix,
  standardScale,
  unexpected,
} from './ratings-common.ts';
import { closed, result, tool, type AgentContext } from './runtime.ts';

const count = t.Integer({ minimum: 0, maximum: Number.MAX_SAFE_INTEGER });
const displayed = t.Union([t.Null(), t.Number({ minimum: 0, maximum: 10 })]);
const published = t.Object(
  {
    questionId: t.Literal(BOOK_REVIEW_QUESTION_ID),
    populationId: t.Literal(PAGE_GLOBAL_CONTEXT),
    scale: standardScale,
    count,
    state: t.Enum(['ready', 'insufficient_data', 'updating'] as const),
    mean: displayed,
    score: displayed,
  },
  closed,
);
const population = t.Object({ population: resourceId, count }, closed);
const base = {
  ...population.properties,
  freshness: t.Object({ asOf: t.Union([t.Null(), t.String({ maxLength: 64 })]), updating: t.Boolean() }, closed),
};
const figure = t.Union([
  t.Object(base, closed),
  t.Object({ ...base, remaining: t.Integer({ minimum: 1, maximum: 10 }) }, closed),
  t.Object(
    {
      ...base,
      mean: t.Number({ minimum: 0, maximum: 4096 }),
      histogram: t.Array(count, { minItems: 1, maxItems: 4097 }),
    },
    closed,
  ),
]);

export function ratingEvidenceTools(context: AgentContext, personal: boolean) {
  const access = personal ? 'private' : 'read';
  const directory = () => context.kernel()['rating-questions'];
  return [
    tool(
      'rating_questions',
      'Find shared rating questions in Global or one selected realm. Only a realm supports grain and literal name prefix. Keep the selection with next, including after a page with no visible questions.',
      t.Object(
        {
          realm: t.Optional(resourceId),
          grain: t.Optional(grain),
          prefix,
          limit: t.Optional(t.Integer({ minimum: 1, maximum: 20 })),
          cursor,
        },
        closed,
      ),
      async (query) => {
        if (query.realm === undefined && (query.grain !== undefined || query.prefix !== undefined))
          invalid('Choose an exact Realm before using a name prefix or grain.');
        checkPrefix(query.prefix);
        const { ratingQuestions, next } = result(await directory().get({ query }));
        checkWindow(ratingQuestions, next, (row) => row.id, query.cursor, query.limit);
        for (const row of ratingQuestions) {
          if (
            checkQuestion(row, row.id).realmId !== query.realm ||
            (query.grain && row.grain !== query.grain) ||
            row.lifecycle?.state === 'retired'
          )
            unexpected();
        }
        return { questions: ratingQuestions, next };
      },
      { access, operations: ['rating.question_list'] },
    ),
    tool(
      'rating_question',
      'Check one exact shared question and its stored scale. Keep Realm origin, immutable meaning and lifecycle separate from a changeable caption. Only the standard question uses half points.',
      t.Object({ questionId: resourceId }, closed),
      async ({ questionId }) => {
        const question = checkQuestion(result(await directory()({ questionId }).get()), questionId);
        return { question, storedUnitsPerPoint: questionId === BOOK_REVIEW_QUESTION_ID ? 2 : 1 };
      },
      { access, operations: ['rating.question_get'] },
    ),
    tool(
      'rating_figure',
      'Read the published Global standard rating for one exact Subject. Mean and Bayesian score are already on 0–10. Keep missing numbers, low data and updating distinct. This never reads an individual answer.',
      t.Object({ targetId: resourceId }, closed),
      async ({ targetId }) => {
        const { figure } = result(await context.kernel().subjects({ id: targetId }).figure.get());
        if (
          !Value.Check(published, figure) ||
          (figure.state === 'ready' ? figure.mean === null : figure.mean !== null || figure.score !== null)
        )
          unexpected();
        return { targetId, figure, measurement: 'published_0_to_10' };
      },
      { access, operations: ['rating.figure_get'] },
    ),
    tool(
      'rating_populations',
      'List visible populations with positive counts for an exact Subject and shared question. Follow next as cursor with that pair even on an empty page. Omissions do not prove absence.',
      t.Object({ ...pair, cursor }, closed),
      async ({ targetId, questionId, ...selection }) => {
        const { populations, next } = result(
          await context
            .kernel()
            .subjects({ id: targetId })
            .ratings.populations.get({
              query: { question: questionId, ...selection },
            }),
        );
        checkWindow(populations, next, (item) => item.population, selection.cursor);
        if (populations.some((row) => !Value.Check(population, row) || !row.count)) unexpected();
        return { targetId, questionId, populations, next, coverage: 'visible_page' };
      },
      { access, operations: ['rating.populations_get'] },
    ),
    tool(
      'rating_aggregate',
      'Compare 1–20 exact population IDs on one Subject and shared question. Means and histograms use rating_question stored units. Preserve freshness and remaining. A zero for a Realm can conceal access denial.',
      t.Object(
        { ...pair, populationIds: t.Array(resourceId, { minItems: 1, maxItems: 20, uniqueItems: true }) },
        closed,
      ),
      async ({ targetId, questionId, populationIds }) => {
        const selected = [...populationIds];
        const page = result(
          await context
            .kernel()
            .subjects({ id: targetId })
            .ratings.get({
              query: { question: questionId, population: selected },
            }),
        );
        if (
          page.question !== questionId ||
          page.subject !== targetId ||
          !Array.isArray(page.figures) ||
          page.figures.length !== selected.length
        )
          unexpected();
        const figures = page.figures.map((row, index) => {
          if (
            !Value.Check(figure, row) ||
            row.population !== selected[index] ||
            (row.freshness.asOf !== null && !Number.isFinite(Date.parse(row.freshness.asOf)))
          )
            unexpected();
          if ('histogram' in row) {
            if (!row.count || row.histogram.reduce((sum, n) => sum + n, 0) !== row.count) unexpected();
            return { ...row, state: 'measured' };
          }
          if ('remaining' in row) {
            if (!row.count) unexpected();
            return { ...row, state: 'below_threshold' };
          }
          if (row.count !== 0) unexpected();
          return { ...row, state: row.population === PAGE_GLOBAL_CONTEXT ? 'zero' : 'zero_or_concealed' };
        });
        return { targetId, questionId, figures, measurement: 'stored_units' };
      },
      { access, operations: ['rating.aggregate_get'] },
    ),
  ];
}

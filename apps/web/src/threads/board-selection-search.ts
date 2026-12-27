import { createServerFn } from '@tanstack/react-start';
import * as v from 'valibot';
import { boardQuestionStatuses } from './board-question-status';
import { boardRequestSort, discussionQuery, type DiscussionFiltersValue } from './discussion-filter-values';
import type { DiscussionOrder } from './discussion-sort';
import { isPublicationScopeId } from './publication-scope';
import { subjectReplyStatuses, type subjectDiscussionSelection } from './subject-discussion-selection';
import {
  readSelectionSearch,
  selectionSearchInput,
  type SelectionSearchReader,
  type SelectionSearchResult,
} from './selection-search-read';

type Input = Parameters<SelectionSearchReader>[0]['data'];
type PlaceInput = Input & { placeId: string; selection: DiscussionFiltersValue & { sort?: DiscussionOrder } };
type SubjectInput = Input & {
  subjectId: string;
  selection: ReturnType<typeof subjectDiscussionSelection>;
};

const id = v.custom<string>(isPublicationScopeId);
const boardInput = v.strictObject({
  ...selectionSearchInput,
  placeId: id,
  selection: v.strictObject({
    sort: v.optional(v.picklist(['new', 'oldest', 'hot', 'active'])),
    query: v.optional(
      v.pipe(
        v.string(),
        v.check((value) => value.isWellFormed() && discussionQuery(value) === value),
      ),
    ),
    questionsOnly: v.optional(v.literal('yes')),
    questionStatus: v.optional(v.picklist(boardQuestionStatuses)),
  }),
});

const subjectInput = v.strictObject({
  ...selectionSearchInput,
  subjectId: id,
  selection: v.pipe(
    v.strictObject({
      kind: v.picklist(['all', 'discussion', 'question']),
      sort: v.picklist(['newest', 'oldest', 'active']),
      replyStatus: v.exactOptional(v.picklist(subjectReplyStatuses)),
    }),
    v.check(({ kind, sort, replyStatus }) => kind !== 'all' || (sort !== 'active' && !replyStatus)),
  ),
});

function terms(input: Input) {
  return {
    phrase: input.phrase,
    includeOpenings: input.includeOpenings,
    ...(input.cursor ? { cursor: input.cursor } : {}),
  };
}

// A private phrase may supplement a public opening filter. Neither search carries a listing cursor.
export const searchBoard = createServerFn({ method: 'POST' })
  .validator((input: PlaceInput) => v.parse(boardInput, input))
  .handler(({ data }): Promise<SelectionSearchResult> =>
    readSelectionSearch(data, (client, fetch) => {
      const { sort, query, questionsOnly, questionStatus } = data.selection;
      return client['publication-places']({ placeId: data.placeId })['discussion-search'].post(
        {
          ...terms(data),
          selection: {
            sort: boardRequestSort(sort ?? 'new'),
            ...(query ? { query } : {}),
            ...(questionsOnly ? { questionsOnly } : {}),
            ...(questionStatus ? { questionStatus } : {}),
          },
        },
        { fetch },
      );
    }),
  );

export const searchSubject = createServerFn({ method: 'POST' })
  .validator((input: SubjectInput) => v.parse(subjectInput, input))
  .handler(({ data }): Promise<SelectionSearchResult> =>
    readSelectionSearch(data, (client, fetch) =>
      client
        .subjects({ id: data.subjectId })
        ['community-search'].post({ ...terms(data), selection: data.selection }, { fetch }),
    ),
  );

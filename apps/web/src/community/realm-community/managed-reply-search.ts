import type { ManagedDiscussionSearchInput } from '@rezics/client';
import { createServerFn } from '@tanstack/react-start';
import * as v from 'valibot';
import {
  selectionSearchInput,
  readSelectionSearch,
  type SelectionSearchReader,
  type SelectionSearchResult,
} from '../../threads/selection-search-read';
import { classificationSelection } from './classification-request';
import { id } from './discussion-policy-schema';

type ManagedInput = Parameters<SelectionSearchReader>[0]['data'] & {
  realmId: string;
  publicRead: boolean;
  selection: ManagedDiscussionSearchInput['selection'];
};

const { fieldsOnly, cursor, ...filters } = classificationSelection;
const input = v.strictObject({
  ...selectionSearchInput,
  realmId: id,
  publicRead: v.boolean(),
  selection: v.strictObject(filters),
});

export const searchManagedDiscussions = createServerFn({ method: 'POST' })
  .validator((value: ManagedInput) => v.parse(input, value))
  .handler(async ({ data }): Promise<SelectionSearchResult> =>
    readSelectionSearch(data, (client, fetch) => {
      const { realmId, publicRead, viewerId, locale, ...search } = data;
      const request: ManagedDiscussionSearchInput = search;
      const realm = client.realms({ realmId });
      return publicRead
        ? realm.publicDiscussionSearch.post(request, { fetch })
        : realm.discussionSearch.post(request, { fetch });
    }),
  );

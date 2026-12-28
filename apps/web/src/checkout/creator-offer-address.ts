import { UUID } from './price';

export type CreatorOfferAddressIssue = { requested: string };
export type CreatorOffersSearch = { cursor?: string; addressIssue?: CreatorOfferAddressIssue };
export type CreatorEditionSearch = {
  editionId?: string;
  editionOrigin?: string;
  addressIssue?: CreatorOfferAddressIssue;
};

function issue(search: Record<string, unknown>, names: string[]): CreatorOfferAddressIssue {
  return {
    requested: names
      .filter((name) => Object.hasOwn(search, name))
      .map((name) => `${name} = ${JSON.stringify(search[name])}`)
      .join('\n'),
  };
}

/** Preserve opaque cursors exactly; only the native reader can validate their signed position. */
export function creatorOffersSearch(search: Record<string, unknown>): CreatorOffersSearch {
  if (search.cursor === undefined || search.cursor === '') return {};
  if (typeof search.cursor !== 'string' || search.cursor.length > 4096)
    return { addressIssue: issue(search, ['cursor']) };
  return { cursor: search.cursor };
}

/** A repeated selector or a misplaced sale-command field needs an explicit correction. */
export function creatorEditionSearch(search: Record<string, unknown>): CreatorEditionSearch {
  const { editionId } = search;
  if (
    Object.hasOwn(search, 'contentEditionId') ||
    (editionId !== undefined && editionId !== '' && (typeof editionId !== 'string' || !UUID.test(editionId)))
  )
    return { addressIssue: issue(search, ['editionId', 'contentEditionId']) };
  const editionOrigin =
    typeof search.editionOrigin === 'string' && search.editionOrigin.length <= 64 ? search.editionOrigin : undefined;
  return {
    ...(editionId ? { editionId } : {}),
    ...(editionOrigin ? { editionOrigin } : {}),
  };
}

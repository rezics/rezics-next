export const editionContentId = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function editionCreateSearch(search: Record<string, unknown>) {
  // An edition parameter always selects resume, including an invalid/missing identifier.
  const editionId =
    search.editionId === undefined ? undefined : typeof search.editionId === 'string' ? search.editionId : '';
  return {
    editionId,
    postId:
      editionId === undefined && typeof search.postId === 'string' && editionContentId.test(search.postId)
        ? search.postId
        : undefined,
    revisionId:
      editionId === undefined && typeof search.revisionId === 'string' && editionContentId.test(search.revisionId)
        ? search.revisionId
        : undefined,
    editionOrigin:
      typeof search.editionOrigin === 'string' && search.editionOrigin.length <= 64 ? search.editionOrigin : undefined,
  };
}

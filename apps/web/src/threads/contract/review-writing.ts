export type ReviewCopyResult = 'saved' | 'occupied' | 'blocked' | 'limit' | 'storage' | 'attachments';
export type ReviewWriting = {
  hasWriting: boolean;
  copy: (placeId: string) => ReviewCopyResult;
};

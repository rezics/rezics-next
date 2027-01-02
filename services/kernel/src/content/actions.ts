import type { ActionCatalogue, ActionMetadata } from '../request/access.ts';

// Shared by the HTTP catalogue and standalone Content workers. Public reading
// happens through the hosted Book. Only a verified opening supplies its floor.
export const MANUSCRIPT_ACTIONS: ActionCatalogue = new Map<string, ActionMetadata>([
  ['manuscript:create', { anonymous: false, authority: 'own-account', 'x-resource-types': ['content.manuscript'] }],
  ['manuscript:read', { anonymous: true, 'x-resource-types': ['content.manuscript'] }],
  ['manuscript:revise', { anonymous: false, 'x-resource-types': ['content.manuscript', 'content.media'] }],
  ['manuscript:delete', { anonymous: false, 'x-resource-types': ['content.manuscript'] }],
  ['manuscript:manage_editors', { anonymous: false, 'x-resource-types': ['content.manuscript'] }],
  ['manuscript:reorder_chapters', { anonymous: false, 'x-resource-types': ['content.manuscript'] }],
  ['manuscript:edit_title', { anonymous: false, 'x-resource-types': ['content.manuscript'] }],
]);

export const NATIVE_CONTENT_ACTIONS: ActionCatalogue = new Map<string, ActionMetadata>([
  ...MANUSCRIPT_ACTIONS,
  ['page:read', { anonymous: true }],
  ['content_favorite:list', { anonymous: false, authority: 'own-account' }],
  ['content_favorite:manage', { anonymous: false, authority: 'own-account' }],
  // Commerce's native Post-sale preparation has no mounted client action.
  ['post:sell', { anonymous: false, 'x-resource-types': ['content.post'] }],
  // A future-thread reservation creates media under the Board's thread authority.
  ['thread:create', { anonymous: false, 'x-resource-types': ['content.media'] }],
]);

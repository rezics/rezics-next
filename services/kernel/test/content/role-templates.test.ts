import { expect, test } from 'bun:test';
import { resolveResourceRoles } from '../../src/access/resource-roles.ts';
import { productionActions } from '../support/production-actions.ts';

test('mounted report creation resolves the Content and Community standing roles', () => {
  const actions = productionActions();
  expect(actions.get('report:create')).toEqual({
    anonymous: true,
    'x-resource-types': [
      'community.realm',
      'community.space',
      'content.board',
      'content.post',
      'content.thread',
      'semantic.subject',
    ],
  });
  expect(actions.get('reaction:set')).toMatchObject({ anonymous: false });
  expect(actions.get('moderation:read_reports')).toMatchObject({ anonymous: false });
  const resolved = resolveResourceRoles(actions);
  expect(resolved.types.get('content.board')).toEqual({
    owner: 'content.board.owner',
    standing: ['content.board.standing'],
  });
  expect(resolved.roles.get('content.board.standing')).toEqual(['report:create', 'thread:create']);
  expect(resolved.types.get('content.thread')).toEqual({
    owner: 'content.thread.owner',
    standing: ['content.thread.standing'],
  });
  expect(resolved.roles.get('content.thread.standing')).toEqual([
    'media:create',
    'post:create',
    'reaction:set',
    'report:create',
  ]);
  expect(resolved.types.get('content.post')).toEqual({
    owner: 'content.post.owner',
    standing: ['content.post.standing'],
  });
  expect(resolved.roles.get('content.post.standing')).toEqual(['reaction:set', 'report:create']);
  expect(resolved.roles.get('community.space.standing')).toEqual(['report:create', 'space:read']);
  expect(resolved.roles.get('community.realm.standing')).toEqual(['realm:join', 'realm:participate', 'report:create']);
  expect(resolved.types.get('content.report')).toEqual({ standing: [] });
});

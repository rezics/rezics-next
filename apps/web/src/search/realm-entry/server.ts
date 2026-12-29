import { createServerFn } from '@tanstack/react-start';
import { validateRealmFollow, writeRealmFollow } from '../../library/realm-follow.server';

export const writeSearchRealmFollow = createServerFn({ method: 'POST' })
  .validator(validateRealmFollow)
  .handler(writeRealmFollow);

import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import * as v from 'valibot';
import { routedIdSchema } from '../kernel/routed-id';

export const realmId = v.pipe(
  routedIdSchema(),
  v.check((id) => id !== PAGE_GLOBAL_CONTEXT),
);

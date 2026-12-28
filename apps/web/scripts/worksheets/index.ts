import { audit } from './audit';
import { changes } from './changes';
import { deliveries } from './deliveries';
import { tasks } from './tasks';
import type { Check } from './records';

export const checks: ReadonlyMap<string, Check> = new Map(
  Object.entries({ ...audit, ...changes, ...deliveries, ...tasks }),
);
export { checkFiles } from './records';

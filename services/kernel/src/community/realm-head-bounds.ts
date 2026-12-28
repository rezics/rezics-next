import { realmPlan } from './eligibility-access-work.ts';
import read from './realm-read.sql';

/** The exact head statement has fixed bounds. Its caller charges the original positional binds. */
export function realmHeadStatementPlan(sql: string) {
  return sql === read.sql ? realmPlan : undefined;
}

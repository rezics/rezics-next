import { bindSqlOperands } from '../database/pg-parameters.ts';
import { collectionRolesSql } from '../access/collection-reader-roles.ts';
import { memoizedValue } from '../memoized.ts';
import source from './private-subject-disclosure.sql';

/** The last two positions accept only columns of the Community observation in this statement. */
function privateSubjectQuery(realms: string, probes: string) {
  return bindSqlOperands(source.sql, ['$1', '$2', '$3', '$4', '$5', '$6', '$7', '$8', realms, probes]);
}

function disclosureSql() {
  return privateSubjectQuery('NULL', 'NULL');
}

export default {
  get sql() {
    return memoizedValue(disclosureSql, disclosureSql);
  },
};

/** No role list arrives as authority. An exact fresh match must precede the per-key denial
 * probes, so the request's prepaid probe count cannot grow during the batch. */
export function orderedMemberQuery() {
  return memoizedValue(orderedMemberQuery, () => {
    const facts = privateSubjectQuery('seen.realms', 'seen.probes').trim().replace(/;$/, '');
    return `WITH verified AS MATERIALIZED (
      SELECT roles.realms, roles.probes FROM (${collectionRolesSql('$7', '$9')}) roles
      WHERE roles.witness = $10::text
    )
    SELECT d.* FROM verified seen CROSS JOIN LATERAL (${facts}) d`;
  });
}

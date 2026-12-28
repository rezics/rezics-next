import openGroups from './open-groups.sql';

/** Only a matching dispatch supplies its operands to Access. */
export function matchOpenGroupsStatement(sql: string) {
  return sql === openGroups.sql ? openGroupsPlan : undefined;
}

/** The batch width includes the decoded groups. The caller charges the original binds separately. */
function openGroupsPlan(
  operands: readonly unknown[],
  wire: { arrayValues(value: unknown): readonly unknown[]; size(value: unknown): number },
) {
  const groups = wire.arrayValues(operands[openGroups.params.indexOf('groups')]);
  return {
    keys: groups.length,
    rows: 4 * groups.length,
    points: groups.length,
    seeks: groups.length,
    output: groups.length,
    width: wire.size({ group: '' }) + wire.size(groups),
  };
}

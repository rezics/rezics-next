import { expect, test } from 'bun:test';
import initializeTime from '../../src/command/initialize-time.sql';
import readTimeout from '../../src/semantic/read-statement-timeout.sql';
import restoreTimeout from '../../src/semantic/restore-statement-timeout.sql';
import { semanticPlannerControls } from './planner-fixtures.ts';

test('only exact Semantic deadline controls pass the unforced plan check', () => {
  for (const control of [readTimeout.sql, restoreTimeout.sql]) {
    expect(control.match(/\bset_config\s*\(/gi)).toHaveLength(1);
    expect(control).toContain("set_config('statement_timeout',");
  }
  const command = initializeTime['~standard'].query.text;
  expect(command).toContain("%2Fcommand%2Finitialize-time.sql'*/;");
  expect(command.match(/\bset_config\s*\(/gi)).toHaveLength(2);
  expect(command).toContain("set_config('lock_timeout', '200ms', true)");
  expect(command).toContain("set_config('statement_timeout', $2::text, true)");
  const refused = [
    'SET LOCAL enable_seqscan = off',
    "SELECT set_config('enable_indexscan', 'on', false)",
    "SELECT SET_CONFIG ('plan_cache_mode', 'force_generic_plan', true)",
    "SELECT set_config('statement_timeout', '0', false)",
    `${readTimeout.sql} SELECT set_config('work_mem','1GB',true)`,
    `${restoreTimeout.sql} SET enable_hashjoin TO off`,
    command.replace("'lock_timeout'", "'plan_cache_mode'"),
    command.replace("'200ms'", "'0'"),
    initializeTime.sql,
    command.replace('initialize-time.sql', 'other.sql'),
    `${command} /* extra */`,
    `${command} SELECT set_config('work_mem','1GB',true)`,
    'SELECT set_config($1, $2, true)',
  ];
  expect(semanticPlannerControls([readTimeout.sql, 'SELECT 1', restoreTimeout.sql, command, ...refused])).toEqual({
    deadlineControls: { bound: 1, restored: 1, command: 1 },
    plannerSettings: refused,
  });
});

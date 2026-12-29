import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { checkHostPressureProgram } from './check-host-pressure.ts';
import { parseRemotePhysicalRunReceipt, parseRunLifetimeFailure, RUN_PRESSURE_FAILURE_MARKER } from './remote-check.ts';
import { remoteLifetimeInfrastructureCause } from './worker-check.ts';

test('pressure admission distinguishes lock contention, unavailable samples and a measured pause', () => {
  const result = spawnSync(
    'python3',
    [
      '-c',
      checkHostPressureProgram +
        `
from tempfile import TemporaryDirectory
from unittest.mock import patch
with TemporaryDirectory() as root, patch.object(Path, 'read_text') as read:
    with (Path(root) / '.host-pressure.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        assert update_host_pressure(root, True) == ('state-lock', False, None)
        read.assert_not_called()
    for missing in [OSError(), 'some avg10=0', 'full avg10=nan']:
        read.side_effect = ['boot', 'full avg10=0', missing]
        assert update_host_pressure(root, True) == ('unavailable', False, None)
    assert not (Path(root) / '.host-pressure.json').exists()
    read.side_effect = ['boot', 'full avg10=0', 'full avg10=10', FileNotFoundError()]
    admission, shed, evidence = update_host_pressure(root, True)
    assert admission == 'paused' and not shed and evidence['ioFull'] == 10
`,
    ],
    { encoding: 'utf8' },
  );
  expect(result.status, result.stderr).toBe(0);
});

test('shared pressure state applies recovery hysteresis and permits one ordinary self-shed per cooldown', () => {
  const result = spawnSync(
    'python3',
    [
      '-c',
      checkHostPressureProgram +
        `
state, shed = pressure_transition({}, 5, 0, 0, 'boot')
assert state['paused'] and not shed
state, shed = pressure_transition(state, 5, 0, 15, 'boot', False)
assert not shed  # Protected priority cannot spend the ordinary shedding opportunity.
state, shed = pressure_transition(state, 5, 0, 15, 'boot', True)
assert shed
state, shed = pressure_transition(state, 5, 0, 44, 'boot', True)
assert not shed
state, shed = pressure_transition(state, 5, 0, 45, 'boot', True)
assert shed
state, _ = pressure_transition(state, 0, 0, 46, 'boot')
state, _ = pressure_transition(state, 0, 2, 75, 'boot')
assert state['paused'] and 'healthySince' not in state
state, _ = pressure_transition(state, 0, 0, 76, 'boot')
state, _ = pressure_transition(state, 0, 0, 106, 'boot')
assert not state['paused']
state, shed = pressure_transition(state, 5, 0, 1, 'new-boot', True)
assert not shed and state['severeSince'] == 1
`,
    ],
    { encoding: 'utf8' },
  );
  expect(result.status, result.stderr).toBe(0);
});

test('pressure interruption requires the same physical receipt and never claims compiler failure or a timeout', () => {
  const receipt = {
    schema: 1 as const,
    status: 'infrastructure-failure' as const,
    phase: 'host-pressure' as const,
    host: 'check-a',
    run: 'owned-run',
    limitMs: 15000,
    elapsedMs: 20,
    pressure: { memoryFull: 5, ioFull: 0, sustainedMs: 15000 },
    command: 'bun typecheck',
  };
  const output = RUN_PRESSURE_FAILURE_MARKER + JSON.stringify(receipt);
  const physical = {
    schema: 1 as const,
    host: 'check-a',
    run: 'owned-run',
    exitCode: 124,
    lifetimeFailure: receipt,
    resources: null,
  };
  expect(parseRunLifetimeFailure(output)).toEqual(receipt);
  expect(parseRemotePhysicalRunReceipt(physical)).toEqual(physical);
  expect(remoteLifetimeInfrastructureCause(output, physical)).toBe(output);
  expect(remoteLifetimeInfrastructureCause(output)).toBeUndefined();
  expect(remoteLifetimeInfrastructureCause(output, { ...physical, run: 'foreign-run' })).toBeUndefined();
  expect(
    parseRunLifetimeFailure(
      RUN_PRESSURE_FAILURE_MARKER +
        JSON.stringify({ ...receipt, pressure: { ...receipt.pressure, sustainedMs: 14000 } }),
    ),
  ).toBeNull();
});

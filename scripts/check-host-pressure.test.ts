import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { checkHostPressureProgram } from './check-host-pressure.ts';
import { parseRemotePhysicalRunReceipt, parseRunLifetimeFailure, RUN_PRESSURE_FAILURE_MARKER } from './remote-check.ts';
import { remoteLifetimeInfrastructureCause } from './worker-check.ts';

test('only valid pressure observations and committed state can sustain a pause recovery or shed', () => {
  const result = spawnSync(
    'python3',
    [
      '-c',
      checkHostPressureProgram +
        `
from tempfile import TemporaryDirectory
from unittest.mock import patch
with TemporaryDirectory() as root:
    saved = Path(root) / '.host-pressure.json'
    def sample(now, io, boot='boot'):
        def read(path):
            if path == saved: return path.read_bytes().decode()
            value = {'boot_id': boot, 'memory': 'full avg10=0', 'io': io}[path.name]
            if isinstance(value, OSError): raise value
            return value
        with patch.object(Path, 'read_text', read), patch.object(time, 'monotonic', return_value=now):
            return update_host_pressure(root, True)

    severe, healthy = 'full avg10=25', 'full avg10=0'
    unavailable = 'unavailable', False, None
    assert sample(0, severe)[:2] == ('paused', False)
    before = saved.read_bytes()
    with (Path(root) / '.host-pressure.lock').open('a') as lock, patch.object(Path, 'read_text') as read:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        assert update_host_pressure(root, True) == ('state-lock', False, None)
        read.assert_not_called()
    assert saved.read_bytes() == before
    for now in range(1, 16):
        assert sample(now, [OSError(), 'some avg10=0', 'full avg10=nan'][now % 3]) == unavailable
    admission, shed, evidence = sample(16, severe)
    assert admission == 'paused' and not shed and evidence['sustainedMs'] == 0
    assert sample(31, severe)[1]

    pending = Path(root) / '.host-pressure.json.pending'
    pending.write_text('{')
    assert sample(32, severe) == unavailable
    assert not pending.exists()
    assert json.loads(saved.read_text()) == {'boot': 'boot', 'paused': True, 'lastShed': 31}
    assert sample(33, healthy)[0] == 'paused'
    assert sample(34, 'some avg10=0') == unavailable
    assert sample(63, healthy)[0] == 'paused'
    assert sample(64, healthy, boot='') == unavailable
    assert sample(93, healthy)[0] == 'paused'
    assert sample(123, healthy)[0] == 'clear'

    assert sample(124, severe)[0] == 'paused'
    with patch.object(Path, 'read_bytes', side_effect=OSError()):
        assert sample(125, severe) == unavailable
    assert sample(140, severe) == unavailable
    assert sample(141, severe)[2]['sustainedMs'] == 0

    for invalid in [{}, {'paused': 0}, {'paused': True, 'healthySince': False},
                    {'paused': True, 'severeSince': '0'}, {'paused': True, 'severeSince': -1},
                    {'paused': True, 'lastShed': float('nan')}, {'paused': True, 'lastShed': 143}]:
        saved.write_text(json.dumps({'boot': 'boot', **invalid}))
        assert sample(142, healthy) == unavailable
    assert sample(1, healthy, boot='new-boot')[0] == 'clear'
    assert sample(2, healthy, boot='new-boot')[0] == 'clear'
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

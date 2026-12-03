import { expect, mock, test } from 'bun:test';
import { prepareDeviceDraftOffline } from './device-draft-offline-link';

class DeviceWorker extends EventTarget {
  observing = false;

  constructor(public state: ServiceWorkerState) {
    super();
  }

  override addEventListener(...args: Parameters<EventTarget['addEventListener']>) {
    if (args[0] === 'statechange') this.observing = true;
    super.addEventListener(...args);
  }

  override removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) {
    if (args[0] === 'statechange') this.observing = false;
    super.removeEventListener(...args);
  }

  change(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
}

function registration(worker: DeviceWorker, slot: 'installing' | 'waiting' | 'active' = 'installing') {
  return { installing: null, waiting: null, active: null, [slot]: worker } as unknown as ServiceWorkerRegistration;
}

test('preparation follows the scoped worker through installation and succeeds on activation', async () => {
  const worker = new DeviceWorker('installing');
  const signal = new AbortController().signal;
  const register = mock(async (_address: string | URL, _options?: RegistrationOptions) => registration(worker));
  let settled = false;
  const outcome = prepareDeviceDraftOffline(signal, { register }).then((result) => {
    settled = true;
    return result;
  });
  await Promise.resolve();
  expect(register.mock.calls).toEqual([['/studio-offline/worker.js', { scope: '/studio-offline/' }]]);
  expect(worker.observing).toBe(true);

  worker.change('installed');
  await Promise.resolve();
  expect(settled).toBe(false);
  worker.change('activating');
  await Promise.resolve();
  expect(settled).toBe(false);
  worker.change('activated');
  expect(await outcome).toBe('ready');
  expect(worker.observing).toBe(false);
});

test('a redundant install fails and a fresh preparation can use the activated worker', async () => {
  const worker = new DeviceWorker('installing');
  const active = new DeviceWorker('activated');
  const signal = new AbortController().signal;
  const register = mock(async () => registration(worker));
  const outcome = prepareDeviceDraftOffline(signal, { register });
  await Promise.resolve();
  worker.change('redundant');
  expect(await outcome).toBe('failed');
  expect(worker.observing).toBe(false);

  register.mockResolvedValueOnce(registration(active, 'active'));
  expect(await prepareDeviceDraftOffline(signal, { register })).toBe('ready');
  expect(active.observing).toBe(false);
  expect(register).toHaveBeenCalledTimes(2);
});

test('cancellation settles before registration and leaves a late worker unobserved', async () => {
  const controller = new AbortController();
  const worker = new DeviceWorker('installing');
  const delayed = Promise.withResolvers<ServiceWorkerRegistration>();
  const register = mock(() => delayed.promise);
  const outcome = prepareDeviceDraftOffline(controller.signal, { register });
  controller.abort();
  expect(await outcome).toBe('cancelled');

  delayed.resolve(registration(worker));
  await Promise.resolve();
  expect(worker.observing).toBe(false);
  expect(await prepareDeviceDraftOffline(controller.signal, { register })).toBe('cancelled');
  expect(register).toHaveBeenCalledTimes(1);
});

test('cancellation removes an attached observer and ignores later activation', async () => {
  const controller = new AbortController();
  const worker = new DeviceWorker('installed');
  const outcome = prepareDeviceDraftOffline(controller.signal, {
    register: async () => registration(worker, 'waiting'),
  });
  await Promise.resolve();
  expect(worker.observing).toBe(true);

  controller.abort();
  expect(await outcome).toBe('cancelled');
  expect(worker.observing).toBe(false);
  worker.change('activated');
  expect(await outcome).toBe('cancelled');
});

test('a rejected registration reports a preparation failure', async () => {
  const outcome = prepareDeviceDraftOffline(new AbortController().signal, {
    async register() {
      throw new TypeError('Registration failed');
    },
  });
  expect(await outcome).toBe('failed');
});

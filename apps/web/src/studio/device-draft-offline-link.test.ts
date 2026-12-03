import { expect, mock, test } from 'bun:test';
import { prepareDeviceDraftOffline } from './device-draft-offline-link';

const scope = 'https://studio.example.test/studio-offline/';

class DeviceWorker extends EventTarget {
  readonly scriptURL = scope + 'worker.js';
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

class DeviceRegistration extends EventTarget {
  readonly scope = scope;
  installing: DeviceWorker | null = null;
  active: DeviceWorker | null = null;
  waiting: DeviceWorker | null = null;
  readonly registration = this as unknown as ServiceWorkerRegistration;
  readonly update = mock(async () => this.registration);

  found(worker: DeviceWorker) {
    this.installing = worker;
    this.dispatchEvent(new Event('updatefound'));
  }

  activate(worker: DeviceWorker) {
    this.installing = null;
    this.active = worker;
    worker.change('activated');
  }
}

const lookup = (registration?: DeviceRegistration) => mock(async (_scope?: string) => registration?.registration);
const first = (registration: DeviceRegistration) =>
  mock(async (_address: string | URL, _options?: RegistrationOptions) => registration.registration);

test('first preparation reports availability only after the scoped worker activates', async () => {
  const worker = new DeviceWorker('installing');
  const registration = new DeviceRegistration();
  registration.installing = worker;
  const getRegistration = lookup();
  const register = first(registration);
  const available = mock<(available: boolean) => void>();
  const outcome = prepareDeviceDraftOffline(new AbortController().signal, available, { getRegistration, register });
  await Bun.sleep(0);
  expect(getRegistration.mock.calls).toEqual([['/studio-offline/']]);
  expect(register.mock.calls).toEqual([['/studio-offline/worker.js', { scope: '/studio-offline/' }]]);
  expect(worker.observing).toBe(true);
  expect(available.mock.calls).toEqual([[false]]);

  worker.change('installed');
  worker.change('activating');
  expect(available.mock.calls).toEqual([[false]]);
  registration.activate(worker);
  expect(await outcome).toBe('ready');
  expect(available.mock.calls).toEqual([[false], [true]]);
  expect(worker.observing).toBe(false);
});

test('an incumbent stays available while an existing candidate fails and through an explicit retry', async () => {
  const incumbent = new DeviceWorker('activated');
  const rejected = new DeviceWorker('installing');
  const registration = new DeviceRegistration();
  registration.active = incumbent;
  registration.installing = rejected;
  const available = mock<(available: boolean) => void>();
  const source = { getRegistration: lookup(registration), register: first(registration) };
  const signal = new AbortController().signal;
  let settled = false;
  const update = prepareDeviceDraftOffline(signal, available, source).then((result) => {
    settled = true;
    return result;
  });
  await Bun.sleep(0);
  expect(available.mock.calls).toEqual([[true]]);
  expect(settled).toBe(false);
  expect(rejected.observing).toBe(true);
  expect(registration.update).not.toHaveBeenCalled();
  expect(source.register).not.toHaveBeenCalled();

  registration.installing = null;
  rejected.change('redundant');
  expect(await update).toBe('failed');
  expect(available.mock.calls).toEqual([[true]]);
  expect(rejected.observing).toBe(false);

  const replacement = new DeviceWorker('installing');
  registration.update.mockImplementationOnce(async () => {
    registration.found(replacement);
    return registration.registration;
  });
  const retry = prepareDeviceDraftOffline(signal, available, source);
  await Bun.sleep(0);
  expect(registration.update).toHaveBeenCalledTimes(1);
  expect(replacement.observing).toBe(true);
  expect(available.mock.calls).toEqual([[true], [true]]);
  registration.activate(replacement);
  expect(await retry).toBe('ready');
  expect(available.mock.calls).toEqual([[true], [true]]);
});

test('an unchanged update is ready and a rejected check keeps the incumbent available', async () => {
  const registration = new DeviceRegistration();
  registration.active = new DeviceWorker('activated');
  const source = { getRegistration: lookup(registration), register: first(registration) };
  const available = mock<(available: boolean) => void>();
  const signal = new AbortController().signal;

  expect(await prepareDeviceDraftOffline(signal, available, source)).toBe('ready');
  registration.update.mockRejectedValueOnce(new TypeError('The update check failed'));
  expect(await prepareDeviceDraftOffline(signal, available, source)).toBe('failed');
  expect(available.mock.calls).toEqual([[true], [true]]);
  expect(source.register).not.toHaveBeenCalled();
});

test('a redundant first install never reports an available shell', async () => {
  const worker = new DeviceWorker('installing');
  const registration = new DeviceRegistration();
  registration.installing = worker;
  const available = mock<(available: boolean) => void>();
  const outcome = prepareDeviceDraftOffline(new AbortController().signal, available, {
    getRegistration: lookup(),
    register: first(registration),
  });
  await Bun.sleep(0);
  worker.change('redundant');
  expect(await outcome).toBe('failed');
  expect(available.mock.calls).toEqual([[false]]);
});

test('a rejected first registration reports failure without an available shell', async () => {
  const available = mock<(available: boolean) => void>();
  expect(
    await prepareDeviceDraftOffline(new AbortController().signal, available, {
      getRegistration: lookup(),
      async register() {
        throw new TypeError('Registration failed');
      },
    }),
  ).toBe('failed');
  expect(available.mock.calls).toEqual([[false]]);
});

test('cancellation during lookup ignores a late incumbent', async () => {
  const controller = new AbortController();
  const registration = new DeviceRegistration();
  registration.active = new DeviceWorker('activated');
  const delayed = Promise.withResolvers<ServiceWorkerRegistration>();
  const source = { getRegistration: mock(() => delayed.promise), register: first(registration) };
  const available = mock<(available: boolean) => void>();
  const outcome = prepareDeviceDraftOffline(controller.signal, available, source);
  controller.abort();
  expect(await outcome).toBe('cancelled');
  delayed.resolve(registration.registration);
  await Bun.sleep(0);
  expect(available).not.toHaveBeenCalled();
  expect(registration.update).not.toHaveBeenCalled();
  expect(source.register).not.toHaveBeenCalled();
});

test('cancellation during registration settles early and leaves a late worker unobserved', async () => {
  const controller = new AbortController();
  const worker = new DeviceWorker('installing');
  const registration = new DeviceRegistration();
  registration.installing = worker;
  const delayed = Promise.withResolvers<ServiceWorkerRegistration>();
  const register = mock(() => delayed.promise);
  const source = { getRegistration: lookup(), register };
  const available = mock<(available: boolean) => void>();
  const outcome = prepareDeviceDraftOffline(controller.signal, available, source);
  await Bun.sleep(0);
  controller.abort();
  expect(await outcome).toBe('cancelled');

  delayed.resolve(registration.registration);
  await Bun.sleep(0);
  expect(worker.observing).toBe(false);
  expect(available.mock.calls).toEqual([[false]]);
  expect(await prepareDeviceDraftOffline(controller.signal, available, source)).toBe('cancelled');
  expect(register).toHaveBeenCalledTimes(1);
});

test('cancellation removes an attached observer and ignores later activation', async () => {
  const controller = new AbortController();
  const worker = new DeviceWorker('installed');
  const registration = new DeviceRegistration();
  registration.waiting = worker;
  const available = mock<(available: boolean) => void>();
  const outcome = prepareDeviceDraftOffline(controller.signal, available, {
    getRegistration: lookup(registration),
    register: first(registration),
  });
  await Bun.sleep(0);
  expect(worker.observing).toBe(true);

  controller.abort();
  expect(await outcome).toBe('cancelled');
  expect(worker.observing).toBe(false);
  worker.change('activated');
  expect(available.mock.calls).toEqual([[false]]);
});

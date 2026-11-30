import { expect, test } from 'bun:test';
import {
  bindKernelDispatch,
  endKernelDependency,
  observeKernelRequest,
  startKernelDependency,
  startKernelTelemetry,
} from '../src/telemetry.ts';

test('only explicit in-process dispatches join a live parent trace', async () => {
  const sink = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(request) {
      await request.arrayBuffer();
      return Response.json({});
    },
  });
  const stop = await startKernelTelemetry({
    REZICS_KERNEL_TELEMETRY: '1',
    OTEL_EXPORTER_OTLP_ENDPOINT: sink.url.origin,
    OTEL_EXPORTER_OTLP_HEADERS: 'x-otlp-api-key=test',
  });
  const request = () => new Request('http://localhost/test');
  const traceId = () => {
    const dependency = startKernelDependency('test dependency', {});
    if (!dependency) throw new Error('Missing request trace');
    const id = dependency.spanContext().traceId;
    endKernelDependency(dependency, false);
    return id;
  };
  const read = (input: Request) => observeKernelRequest(input, async () => new Response(traceId()));
  try {
    const deferred = request();
    const outer = await observeKernelRequest(request(), async () => {
      const parent = traceId();
      const child = bindKernelDispatch(request());
      bindKernelDispatch(deferred);
      const [nested, inbound] = await Promise.all([read(child), read(request())]);
      expect(await nested.text()).toBe(parent);
      expect(await inbound.text()).not.toBe(parent);
      expect(await (await read(child)).text()).not.toBe(parent);
      return new Response(parent);
    });
    expect(await (await read(deferred)).text()).not.toBe(await outer.text());
  } finally {
    await stop?.();
    await sink.stop();
  }
});

import { AsyncLocalStorage } from 'node:async_hooks';
import {
  ROOT_CONTEXT,
  SeverityNumber,
  SpanKind,
  SpanStatusCode,
  trace,
  type Attributes,
  type Context,
  type Logger,
  type Span,
  type Tracer,
} from '@opentelemetry/api';

type RequestTrace = {
  span: Span;
  context: Context;
  method: string;
  attributes: Attributes;
  closed: boolean;
};
const requests = new AsyncLocalStorage<RequestTrace | undefined>();
const dispatchParents = new WeakMap<Request, RequestTrace>();
let telemetry: { tracer: Tracer; logger: Logger } | undefined;

export function kernelTelemetryEnabled(): boolean {
  return telemetry !== undefined;
}

/** Export only when the local development stack explicitly enables telemetry. */
export async function startKernelTelemetry(env: NodeJS.ProcessEnv = process.env) {
  if (env.REZICS_KERNEL_TELEMETRY !== '1') return undefined;
  const target = new URL(env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://127.0.0.1:4318');
  const header = /(?:^|,)\s*x-otlp-api-key\s*=\s*([^,]+?)\s*(?:,|$)/i.exec(env.OTEL_EXPORTER_OTLP_HEADERS ?? '');
  const key = env.REZICS_ASPIRE_OTLP_KEY ?? (header?.[1] && decodeURIComponent(header[1]));
  if (
    target.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(target.hostname) ||
    target.username ||
    target.password ||
    !key
  )
    throw new Error('Kernel development telemetry requires a loopback HTTP endpoint and an OTLP API key');

  const [
    { TracerProvider, BatchSpanProcessor },
    { LoggerProvider, BatchLogRecordProcessor },
    { resourceFromAttributes },
    { OTLPTraceExporter },
    { OTLPLogExporter },
  ] = await Promise.all([
    import('@opentelemetry/sdk-trace'),
    import('@opentelemetry/sdk-logs'),
    import('@opentelemetry/resources'),
    import('@opentelemetry/exporter-trace-otlp-proto'),
    import('@opentelemetry/exporter-logs-otlp-proto'),
  ]);
  const resource = resourceFromAttributes({ 'service.name': 'rezics-kernel' });
  const exporter = {
    headers: { 'x-otlp-api-key': key },
    timeoutMillis: 1500,
  };
  const tracerProvider = new TracerProvider({
    resource,
    spanProcessors: [
      new BatchSpanProcessor({
        exporter: new OTLPTraceExporter({ ...exporter, url: new URL('/v1/traces', target).href }),
        scheduledDelayMillis: 1000,
        exportTimeoutMillis: 2000,
      }),
    ],
  });
  const loggerProvider = new LoggerProvider({
    resource,
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({ ...exporter, url: new URL('/v1/logs', target).href }),
        scheduledDelayMillis: 1000,
        exportTimeoutMillis: 2000,
      }),
    ],
  });
  telemetry = { tracer: tracerProvider.getTracer('rezics.kernel'), logger: loggerProvider.getLogger('rezics.kernel') };
  return async () => {
    telemetry = undefined;
    await Promise.allSettled([tracerProvider.shutdown(), loggerProvider.shutdown()]);
  };
}

/** Only a request explicitly dispatched inside this kernel can inherit its caller's span. */
export function bindKernelDispatch(request: Request): Request {
  const parent = requests.getStore();
  if (parent && !parent.closed) dispatchParents.set(request, parent);
  return request;
}

export function observeKernelRequest(request: Request, run: () => Promise<Response>): Promise<Response> {
  const enabled = telemetry;
  if (!enabled) return run();
  const parent = dispatchParents.get(request);
  if (parent) dispatchParents.delete(request);
  const context = parent && !parent.closed ? parent.context : ROOT_CONTEXT;
  const method = /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS|CONNECT|TRACE)$/.test(request.method)
    ? request.method
    : '_OTHER';
  const attributes: Attributes = { 'http.request.method': method };
  const span = enabled.tracer.startSpan(method, { kind: SpanKind.SERVER, attributes }, context);
  const scope = { span, context: trace.setSpan(context, span), method, attributes, closed: false };
  const start = performance.now();
  return requests.run(scope, async () => {
    let failed = true;
    try {
      const response = await run();
      attributes['http.response.status_code'] = response.status;
      span.setAttribute('http.response.status_code', response.status);
      failed = response.status >= 500;
      return response;
    } finally {
      scope.closed = true;
      if (failed) span.setStatus({ code: SpanStatusCode.ERROR });
      enabled.logger.emit({
        context: scope.context,
        body: 'Kernel HTTP request completed',
        severityNumber: failed ? SeverityNumber.ERROR : SeverityNumber.INFO,
        severityText: failed ? 'ERROR' : 'INFO',
        attributes: { ...attributes, 'rezics.http.duration_ms': performance.now() - start },
      });
      span.end();
    }
  });
}

export function noteKernelRoute(route: string, requestId: string) {
  const observed = requests.getStore();
  if (!observed || observed.closed) return;
  const attributes = { 'http.route': route, 'rezics.request.id': requestId };
  Object.assign(observed.attributes, attributes);
  observed.span.updateName(`${observed.method} ${route}`).setAttributes(attributes);
}

export function noteKernelSearchMode(mode: 'book' | 'discovery' | 'release-groups' | 'subjects') {
  const observed = requests.getStore();
  if (!observed || observed.closed) return;
  observed.attributes['rezics.search.mode'] = mode;
  observed.span.setAttribute('rezics.search.mode', mode);
}

export function startKernelDependency(name: string, attributes: Attributes): Span | undefined {
  const scope = requests.getStore();
  if (scope && !scope.closed)
    return telemetry?.tracer.startSpan(name, { kind: SpanKind.CLIENT, attributes }, scope.context);
}

export function endKernelDependency(span: Span, failed: boolean) {
  if (failed) span.setStatus({ code: SpanStatusCode.ERROR });
  span.end();
}

/** A pool callback may run when an unrelated checkout releases its connection. */
export function bindKernelTelemetry<T extends (...args: never[]) => unknown>(callback: T): T {
  if (!telemetry) return callback;
  const scope = requests.getStore();
  return function (this: ThisParameterType<T>, ...args: Parameters<T>) {
    return requests.run(scope, () => callback.apply(this, args));
  } as T;
}

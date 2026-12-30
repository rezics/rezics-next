import { fileURLToPath } from 'node:url';
import { createBuilder, HealthStatus, OtlpProtocol } from './.aspire/modules/aspire.mjs';

const endpoints: {
  web: string;
  issuer: string;
  native: string;
  kernel: string;
  postgres: string;
  search: string;
  presence: string;
} = JSON.parse(process.env.REZICS_ASPIRE_ENDPOINTS ?? 'null');
const bun = process.env.REZICS_ASPIRE_BUN;
const frontendBindings = process.env.REZICS_ASPIRE_FRONTEND_BINDINGS;
if (!endpoints || !bun || !frontendBindings) throw new Error('Start the AppHost through go-task dev:aspire');
const root = fileURLToPath(new URL('../', import.meta.url));
const builder = await createBuilder();
const origins = {
  REZICS_LOCAL_STACK_WEB_ORIGIN: endpoints.web,
  REZICS_LOCAL_STACK_ISSUER_ORIGIN: endpoints.issuer,
  REZICS_LOCAL_STACK_NATIVE_ORIGIN: endpoints.native,
  REZICS_LOCAL_STACK_KERNEL_ORIGIN: endpoints.kernel,
};

async function application(name: string, role: string, origin: string, healthPath: string, startupPath?: string) {
  const port = Number(new URL(origin).port || '80');
  const probe = async (path: string) => {
    const response = await fetch(new URL(path, origin), { signal: AbortSignal.timeout(3000) }).catch(() => null);
    await response?.body?.cancel().catch(() => {});
    return response?.ok === true;
  };
  let started = false;
  await builder.addHealthCheck(name, async () => {
    const alive = await probe(healthPath);
    started = alive && (started || startupPath === undefined || (await probe(startupPath)));
    return { status: started ? HealthStatus.Healthy : HealthStatus.Unhealthy };
  });
  const resource = await builder
    .addExecutable(name, bun!, root, ['services/auth/scripts/dev-stack.ts', role])
    .withHttpEndpoint({ name: 'http', port, targetPort: port, isProxied: false })
    .withUrlForEndpoint('http', async (url) => {
      url.url = origin;
    })
    .withHealthCheck(name)
    .withEnvironment('REZICS_ASPIRE_MANAGED', '1');
  for (const [variable, value] of Object.entries(origins)) await resource.withEnvironment(variable, value);
  return resource;
}

// Infrastructure already belongs to dev:infra. These entries only describe its existing endpoints.
await builder.addConnectionString('postgresql').withConnectionProperty('Uri', endpoints.postgres);
await builder.addConnectionString('presence').withConnectionProperty('Uri', endpoints.presence);
await builder.addExternalService('opensearch', endpoints.search).withHttpHealthCheck({ path: '/_cluster/health' });

const identity = await application('native-auth-and-kernel-worker', 'host', endpoints.native, '/_local/health');
const kernel = await application('rezics-kernel', 'kernel', endpoints.kernel, '/health');
await kernel
  .waitFor(identity)
  .withOtlpExporter({ protocol: OtlpProtocol.HttpProtobuf })
  .withEnvironment('REZICS_KERNEL_TELEMETRY', '1');
const auth = await application('auth-pages', 'pages', endpoints.issuer, '/.well-known/openid-configuration');
await auth.waitFor(kernel).withEnvironment('REZICS_ASPIRE_FRONTEND_BINDINGS', frontendBindings);
const web = await application('rezics-web', 'web', endpoints.web, '/_local/health', '/en');
await web.waitFor(auth).withEnvironment('REZICS_ASPIRE_FRONTEND_BINDINGS', frontendBindings);

await builder.build().run();

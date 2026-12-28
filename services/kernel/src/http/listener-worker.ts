import 'reylo/register';

// Each isolate must install the SQL loader before the Kernel import graph is linked.
const { runHttpListenerWorker } = await import('../server.ts');
await runHttpListenerWorker();

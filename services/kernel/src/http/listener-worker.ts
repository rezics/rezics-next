import 'reylo/register';

// Each isolate must install the SQL loader before the Kernel import graph is linked.
await import('../server.ts');

import 'reylo/register';
import { parentPort, workerData } from 'node:worker_threads';

if (!parentPort) throw new Error('Missing relation supervisor');
try {
  // Link SQL modules only after installing the per-isolate loader.
  const { runRelations } = await import('./relation-runtime.ts');
  await runRelations(parentPort, workerData);
  parentPort.postMessage('drained');
} catch {
  // Neither configuration nor errors from the driver may cross this port.
  parentPort.postMessage('failed');
} finally {
  parentPort.close();
}

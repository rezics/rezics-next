import { importsWorkModule } from '../../src/imports/erasure.ts';
import { readWorkerConfig, startWorker } from '../../src/worker.ts';

// Keep the real relay, native transfer, and independent due service. The
// parent supplies this isolated installation's authoritative inventory.
const worker = await startWorker(readWorkerConfig(process.env), [importsWorkModule]);
console.log('imports-worker-ready');
const stop = () => void worker.stop();
process.once('SIGINT', stop);
process.once('SIGTERM', stop);

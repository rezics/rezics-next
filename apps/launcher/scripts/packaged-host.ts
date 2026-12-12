import { providerFlag } from '../../../packages/launcher-core/src/extensions/provider-protocol.ts';

// Keep the author kit standalone. Worker mode never opens a profile or loads host command handlers.
if (process.argv.length === 3 && process.argv[2] === providerFlag) {
  await import('../../../packages/launcher-core/src/extensions/provider-child.ts');
} else {
  await import('./host.ts');
}

export default {
  worker: {
    name: 'rezics-updates',
    entrypoint: './src/index.ts',
    compatibilityDate: '2026-10-25',
    domains: ['updates.rezics.com'],
    workersDev: false,
    exports: { Channel: { type: 'durable-object', storage: 'sqlite' } },
    env: { CHANNELS: { type: 'durable-object', worker: 'rezics-updates', exportName: 'Channel' } },
  },
};

import { isMainThread } from 'node:worker_threads';

// Each listener still loads the complete production graph and its real SQL.
// The process that only splits budgets and supervises must load neither.
if (isMainThread)
  Bun.plugin({
    name: 'http-supervisor-imports',
    setup(build) {
      build.onResolve({ filter: /(?:\.sql|\/server-host\.ts|\/http\/kernel\.ts)$/ }, () => {
        throw new Error('The HTTP supervisor loaded a listener dependency');
      });
    },
  });

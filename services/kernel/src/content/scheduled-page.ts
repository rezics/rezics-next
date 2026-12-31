import { DBOS, type StepConfig } from '@dbos-inc/dbos-sdk';

class PageFailure extends Error {
  constructor(readonly retryable: boolean) {
    super('Content maintenance page failed');
  }
}

/** Native cursors and row data stay in the owner. Let DBOS retry the page
 * in process so that transient exceptions never become operation outputs.
 * Classify the original exception before discarding its query and operands. */
export function registerContentPage<Args extends unknown[], Result extends boolean | void>(
  run: (...args: Args) => Promise<Result>,
  options: Pick<StepConfig, 'retriesAllowed' | 'intervalSeconds' | 'maxAttempts' | 'backoffRate' | 'shouldRetry'> & {
    name: string;
  },
) {
  const { shouldRetry, ...config } = options;
  return DBOS.registerStep(
    async (...args: Args) => {
      try {
        return await run(...args);
      } catch (error) {
        throw new PageFailure(shouldRetry ? await shouldRetry(error) : true);
      }
    },
    {
      ...config,
      durableRetries: false,
      ...(shouldRetry && { shouldRetry: (error: unknown) => error instanceof PageFailure && error.retryable }),
    },
  );
}

import { pickText } from '@rezics/composition';
import * as v from 'valibot';
import type {
  ContextDirectoryInput,
  ContextDirectoryResult,
  NativeContextDirectory,
} from '../kernel/context-directory';
import { ContextChoiceError, unavailableContextChoiceSource, type ContextChoiceSource } from './setup-context-picker';
import type { SetupChoice, SetupFailure } from './realm-setup';

export const setupContextDirectorySchema = v.strictObject({
  query: v.pipe(v.string(), v.maxLength(256)),
  cursor: v.optional(v.string()),
});

/** Explicit unavailable injection for consumers without a directory dependency. */
export const unavailableNativeContextDirectory: NativeContextDirectory = {
  async get() {
    return { data: null, error: 'unavailable', status: 503 };
  },
};

/** Directory labels are display data. Choosing still performs the independent native Context GET. */
export function nativeContextChoiceSource(
  directory: (input: ContextDirectoryInput) => Promise<ContextDirectoryResult>,
  verifyChoice: (id: string) => Promise<SetupChoice | SetupFailure>,
  locale: string,
): ContextChoiceSource {
  return {
    async search(input) {
      const result = await directory(input);
      if (input.signal?.aborted) throw new ContextChoiceError('unavailable');
      if ('kind' in result) throw new ContextChoiceError(result.kind);
      return {
        contexts: result.contexts
          .filter((entry) => entry.state === 'active')
          .map((entry) => ({ id: entry.id, label: pickText(entry.labels, locale).text || entry.id })),
        next: result.next,
      };
    },
    resolve: unavailableContextChoiceSource(verifyChoice).resolve,
  };
}

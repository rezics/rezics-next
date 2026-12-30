import { documentContainsMedia } from '@rezics/document/snapshot';
import type { ContentAmbient, ContentAuthoredFieldInput } from '../contract/index.ts';
import { admitAuthoredFieldInput } from '../core/index.ts';

export class AuthoredFieldRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthoredFieldRejectedError';
  }
}

export function createAuthoredFields(ambient: ContentAmbient) {
  return {
    admit(input: ContentAuthoredFieldInput): void {
      const reason = admitAuthoredFieldInput(input);
      if (reason) throw new AuthoredFieldRejectedError(reason);
      const body = input.document;
      if (documentContainsMedia(body && typeof body === 'object' && 'doc' in body ? body.doc : body))
        throw new AuthoredFieldRejectedError('Authored field documents cannot contain image or media nodes');
    },
    nextId(): string {
      return ambient.id();
    },
  };
}

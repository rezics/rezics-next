import type { ExtensionReview, ExtensionSource } from '@rezics/launcher-contract';
import { searchMarketplace } from '@rezics/launcher-core';
import { createHash, randomUUID } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { marketplaceExamples } from '../shared/marketplace';

const link =
  /^https:\/\/github\.com\/[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/(?!\.{1,2}(?:\/|$))[a-zA-Z0-9_.-]{1,100}(?:\/releases\/download\/v?\d{1,9}\.\d{1,9}\.\d{1,9}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,191}\.rezext)?$/u;

export async function writeClipboardText(value: string) {
  const { clipboard } = await import('electron');
  clipboard.writeText(value);
}

export function marketplaceRpc(
  preview: (source: ExtensionSource, epoch: number) => Promise<ExtensionReview>,
  generation: () => number,
  directory = tmpdir(),
  writeClipboard = writeClipboardText,
) {
  let current: AbortController | undefined;
  // Keep only the allowlisted examples requested in this window. Installation rereads the reviewed bytes.
  const files = new Map<string, Promise<string>>();

  return {
    handlers: {
      async previewMarketplaceExample(id: unknown) {
        const example = marketplaceExamples.find((manifest) => manifest.id === id);
        if (!example) throw new Error('Choose an example included with REZICS Library.');
        const epoch = generation();
        const bytes = JSON.stringify(example);
        let file = files.get(example.id);
        if (!file) {
          const path = join(directory, 'rezics-example-' + randomUUID() + '.rezext');
          file = writeFile(path, bytes, { flag: 'wx', mode: 0o600 }).then(() => path);
          files.set(example.id, file);
        }
        const path = await file;
        if (epoch !== generation()) throw new Error('Review the example in the current window.');
        const review = await preview({ kind: 'file', file: path }, epoch);
        if (review.source.sha256 !== createHash('sha256').update(bytes).digest('hex'))
          throw new Error('The local example changed. Reopen REZICS Library to review it again.');
        return review;
      },
      async searchMarketplace(query: unknown, page: unknown) {
        if (typeof query !== 'string' || typeof page !== 'number') throw new Error('Invalid GitHub search.');
        current?.abort();
        const request = new AbortController();
        current = request;
        try {
          return await searchMarketplace(query, page, { signal: request.signal });
        } finally {
          if (current === request) current = undefined;
        }
      },
      async copyMarketplaceLink(value: unknown) {
        if (typeof value !== 'string' || value.length > 512 || (!link.test(value) && !/^[a-f0-9]{64}$/u.test(value)))
          throw new Error('Choose a GitHub repository, extension release or SHA-256 to copy.');
        await writeClipboard(value);
      },
    },
    abandon() {
      current?.abort();
      current = undefined;
      for (const file of files.values()) void file.then(unlink).catch(() => {});
      files.clear();
    },
  };
}

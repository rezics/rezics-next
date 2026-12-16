// Read public GitHub repository and release metadata and prepare native Catalogue drafts for review.
import { parseArgs } from 'node:util';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { readGitHubRelease, type GitHubReleaseInput } from '../../packages/distribution/src/github.ts';

function request(): GitHubReleaseInput {
  const string = { type: 'string' } as const;
  const {
    values: { repo, latest, tag, file, url },
  } = parseArgs({ options: { repo: string, latest: { type: 'boolean' }, tag: string, file: string, url: string } });
  if (url !== undefined) {
    if (repo !== undefined || latest !== undefined || file !== undefined || tag !== undefined)
      throw new Error('Use --url on its own.');
    return { url };
  }
  if (!repo || !!latest === (tag !== undefined))
    throw new Error('Use --repo owner/repository with --tag TAG or --latest. Optionally select --file NAME.');
  const target = { repository: repo, ...(file !== undefined ? { file } : {}) };
  return tag !== undefined ? { ...target, tag } : { ...target, latest: true };
}

const review = await readGitHubRelease(request());
for (const { item, assetId } of review.assets) {
  const { violations } = checkSubjectInput(item, bundledRelease);
  if (violations.length)
    throw new Error(
      'Cannot prepare GitHub asset ' + assetId + ' for the bundled release. ' + JSON.stringify(violations),
    );
}
console.log(JSON.stringify({ release: bundledDigest, ...review }, null, 2));

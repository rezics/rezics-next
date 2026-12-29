import type { ManualModStatus } from '@rezics/launcher-core';
import { manualJobPageSize, type ManualModApi, type ModExportReview } from '../../shared/manual-mods';

export function manualModFixture(jobs: ManualModStatus[], rejectFirst = false): ManualModApi {
  let review: ModExportReview | undefined;
  function read(job: string) {
    const status = jobs.find((entry) => entry.job === job);
    if (!status) throw new Error('Collection unavailable.');
    return status;
  }
  return {
    async listManualModJobs(offset) {
      return {
        entries: jobs.slice(offset, offset + manualJobPageSize).map(({ job, items }) => ({
          job,
          count: items.length,
          saved: items.filter((item) => item.status !== 'missing').length,
          first: items[0]!.id,
        })),
        total: jobs.length,
      };
    },
    async readManualModJob(job) {
      return structuredClone(read(job));
    },
    async openManualModSource() {
      throw new Error('Browser unavailable in this simulation. Inspect the source address under the checksum.');
    },
    async chooseManualModFile(job, id) {
      const current = read(job);
      if (rejectFirst) {
        rejectFirst = false;
        throw new Error('The file does not match the requested digest. Check the version and choose another copy.');
      }
      current.items.find((item) => item.id === id)!.status = 'available';
      if (current.items.every((item) => item.status === 'available')) current.state = 'available';
      return structuredClone(current);
    },
    async chooseManualModExport(job, id) {
      const item = read(job).items.find((item) => item.id === id)!;
      review = {
        job,
        id,
        algorithm: item.algorithm,
        digest: item.digest,
        size: item.size ?? 582960,
        file: 'D:/Downloads/' + (item.filename ?? 'verified.jar'),
        revision: '3'.repeat(64),
      };
      return review;
    },
    async finishManualModExport(revision) {
      if (review?.revision !== revision) throw new Error('Review that destination again.');
      review = undefined;
    },
    async removeManualModJob(job) {
      jobs.splice(jobs.indexOf(read(job)), 1);
    },
  };
}

import type { KernelClient } from '@rezics/client';
import { reviewedSeries } from '../knowledge/series/address';
import { readKnowledgePublicDocument } from '../knowledge/research/evidence';
import { readWithin } from '../kernel/read-deadline';
import { profileNote, type PublicationCheck, type ShowcaseResult } from './profile-showcase';

/** One body at a time across the entire batch. Retain only the checked title or the reason for a gap. */
export async function checkProfilePublications(
  client: KernelClient,
  ids: string[],
  caller?: AbortSignal,
): Promise<Map<string, ShowcaseResult>> {
  const results = new Map<string, ShowcaseResult>();
  const checks = new Map<string, PublicationCheck>();
  if (!ids.length) return results;
  try {
    await readWithin(
      async (signal) => {
        for (const id of ids) {
          const single = profileNote(id);
          const requests = single ? [single.request] : reviewedSeries(id)?.requests;
          if (!requests) continue;
          const notes: PublicationCheck[] = [];
          for (const request of requests) {
            signal.throwIfAborted();
            const key = JSON.stringify([request.documentId, request.revisionId, request.citation]);
            let check = checks.get(key);
            if (!check) {
              const read = await readKnowledgePublicDocument(client, request, signal);
              signal.throwIfAborted();
              check =
                read.state === 'ready'
                  ? { state: 'public', title: read.document.title }
                  : { state: read.state === 'denied' || read.state === 'not-found' ? 'hidden' : 'failed' };
              checks.set(key, check);
            }
            notes.push(check);
          }
          if (single) {
            results.set(id, notes[0]!);
            continue;
          }
          results.set(
            id,
            notes.some((note) => note.state === 'failed')
              ? { state: 'failed', notes }
              : notes.some((note) => note.state === 'hidden')
                ? { state: 'hidden', notes }
                : { state: 'public', title: String(notes.length), notes },
          );
        }
      },
      caller,
      4000,
    );
  } catch {
    // Missing outcomes fail closed. Never retry a current or authenticated read.
  }
  return results;
}

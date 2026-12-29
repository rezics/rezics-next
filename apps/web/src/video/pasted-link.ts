import { videoInterval, type VideoReference } from '@rezics/document/snapshot';
import type { EntityPickerSubject } from '@rezics/ui/entity-picker';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { entryInput } from '../features/catalogue/entry-lookup';
import { m } from '../paraglide/messages.js';
import { siteLink } from '../paths/site-link';
import { addressOrId } from '../subject/pasted-reference';
import { readVideoLink } from './links';
import { videoSource } from './passage';

export type VideoChoice = EntityPickerSubject & { video?: VideoReference };

export function hasVideoFragment(text: string) {
  return /#video(?:\?|$)/iu.test(text) && (text.trimStart().startsWith('#') || addressOrId(text));
}

/** A title continues to search, a malformed link returns null, and only the public Subject ID goes to lookup. */
export function pastedVideoLink(
  input: string,
  origin = globalThis.location?.origin ?? 'https://rezics.com',
): VideoReference | null | undefined {
  const text = input.trim();
  if (!addressOrId(text) && !hasVideoFragment(text)) return;
  if (text.length > 2048 || /\s/u.test(text)) return null;
  const at = text.indexOf('#');
  const base = at < 0 ? text : text.slice(0, at);
  const entry = entryInput(base, origin);
  if (entry.kind !== 'exact') return null;
  if (at < 0) return { subjectId: entry.id };
  const parts = siteLink(base, origin)?.parts;
  const hash = text.slice(at);
  // Cite exports the title-independent /subjects/:id address. The player shares the version with a slug.
  if (parts?.[0] !== 'subjects' || !hash.startsWith('#video?')) return null;
  const link = readVideoLink(entry.id, hash);
  if (!link) return null;
  return link.sourceId ? { ...link.reference, sourceId: link.sourceId } : link.reference;
}

export function videoLinkChoice(
  choice: EntityPickerSubject | undefined,
  reference: VideoReference,
): VideoChoice | undefined {
  if (choice?.id !== reference.subjectId || !choice.types.some(videoSource)) return;
  const source = reference.sourceId && m.video_player_fixed() + ' ' + shortenIdentifier(reference.sourceId);
  const detail = [choice.detail, source, videoInterval(reference)].filter(Boolean).join(' · ');
  return { ...choice, video: reference, ...(detail && { detail }) };
}

import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { coverSubject } from '../subject-row';
import type { LibrarySubject } from '../subject-summary';

export function shelfCover(subject: LibrarySubject | null) {
  return {
    subject: coverSubject(subject),
    cover: subject?.cover ?? null,
    src: coverSrc,
    labels: {
      withheld: m.thread_cover_withheld(),
      reveal: m.thread_cover_reveal(),
      credit: m.thread_cover_credit(),
      via: m.thread_cover_via(),
    },
  };
}

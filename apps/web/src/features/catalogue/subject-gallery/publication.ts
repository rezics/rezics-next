import { defaultReader } from '../../../subject/reader-settings';
import { projectSubjectGallery } from './model';

/** Public metadata keeps each admitted video occurrence, independently of the visiting reader. */
export function publicGalleryVideos(input: Omit<Parameters<typeof projectSubjectGallery>[0], 'reader'>) {
  const videos = [];
  for (const entry of projectSubjectGallery({ ...input, reader: defaultReader })) {
    if (entry.kind !== 'work' || entry.medium !== 'video') continue;
    const { id, label, type } = entry.target;
    videos.push({ id, label, type, caption: entry.title, credit: entry.credit });
  }
  return videos;
}

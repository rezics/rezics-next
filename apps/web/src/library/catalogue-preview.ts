import { useEffect, useRef, useState } from 'react';
import { usePreviews } from '../threads/subject-boards/preview-scope';

/** Only catalogue IDs cross the preview boundary. A preview never selects or rewrites the command target. */
export function useCataloguePreview(target: string | null | undefined) {
  const root = useRef<HTMLDivElement>(null);
  const [nearby, setNearby] = useState(false);
  useEffect(() => {
    if (!root.current || nearby) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNearby(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNearby(true);
          observer.disconnect();
        }
      },
      { rootMargin: '400px' },
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [nearby]);
  const id = target?.toLowerCase();
  const previews = usePreviews(nearby && id ? [id] : []);
  const record = previews.get(id);
  return { root, id, record, previews };
}

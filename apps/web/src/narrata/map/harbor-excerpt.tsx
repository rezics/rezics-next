import { useEffect, useRef, useState } from 'react';
import { harborLightsChapter, type HarborLightsScope, type HarborLightsLocale } from './harbor-lights-map-fixture';

export function HarborExcerpt({ locale, scope }: { locale: HarborLightsLocale; scope: HarborLightsScope }) {
  const [chapter, setChapter] = useState<string>();
  const chapterHeading = useRef<HTMLHeadingElement>(null);
  const openChapter = chapter ? harborLightsChapter(chapter, locale, scope) : null;
  useEffect(() => {
    function fromHash() {
      const value = window.location.hash.match(/^#chapter-(storm-\d+-\d+-\d+)$/)?.[1];
      setChapter(value);
    }
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);
  useEffect(() => {
    if (!chapter || !openChapter) return;
    const frame = requestAnimationFrame(() => {
      chapterHeading.current?.focus({ preventScroll: true });
      chapterHeading.current?.closest('article')?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [chapter, openChapter?.title]);

  return openChapter ? (
    <article className="mx-auto grid w-full max-w-3xl gap-3 border-t py-5">
      <h2
        id={`chapter-${chapter}`}
        ref={chapterHeading}
        tabIndex={-1}
        className="scroll-mt-24 font-work-title text-2xl font-semibold"
      >
        {openChapter.title}
      </h2>
      <p className="text-lg leading-relaxed">{openChapter.excerpt}</p>
    </article>
  ) : null;
}

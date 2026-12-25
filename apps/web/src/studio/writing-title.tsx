import { Textarea } from '@rezics/ui/shadcn/textarea';
import { useEffect, useState, type ComponentProps, type RefObject } from 'react';

/** Let long titles wrap while preserving a single line of text in the document. */
export function WritingTitle({
  onTitle,
  label,
  ...props
}: Omit<ComponentProps<'textarea'>, 'onChange'> & { label: string; onTitle: (title: string) => void }) {
  return (
    <Textarea
      aria-label={label}
      placeholder={label}
      {...props}
      rows={1}
      className="studio-writing-title"
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.preventDefault();
      }}
      onChange={(event) => onTitle(event.target.value.replace(/[\r\n]+/g, ' '))}
    />
  );
}

/** Keep the current document identifiable when editing far below its heading. */
export function ScrolledTitle({ canvas, title }: { canvas: RefObject<HTMLElement | null>; title: string }) {
  const [above, setAbove] = useState(false);
  useEffect(() => {
    const field = canvas.current?.querySelector('.studio-writing-title');
    if (!field || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setAbove(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [canvas]);
  if (!above || !title.trim()) return null;
  return (
    <button
      type="button"
      className="studio-scrolled-title absolute inset-x-0 top-full truncate border-b bg-background py-2 text-start font-semibold hover:underline"
      onClick={() => canvas.current?.querySelector<HTMLTextAreaElement>('.studio-writing-title')?.focus()}
    >
      {title}
    </button>
  );
}

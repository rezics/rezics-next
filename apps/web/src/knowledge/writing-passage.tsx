import type { DocumentNode } from '@rezics/document';

// Only admitted text is shown. No document components, links or resource lookups in file review.
export function Passage({ parts, run, wording }: { parts: DocumentNode[]; run: number; wording?: string }) {
  return parts.map((part, index) => {
    const has = (type: string) => part.marks?.some((mark) => mark.type === type);
    let words: React.ReactNode = index === run ? (wording ?? part.text) : part.text;
    if (has('bold')) words = <strong>{words}</strong>;
    if (has('italic')) words = <em>{words}</em>;
    if (has('code')) words = <code>{words}</code>;
    return (
      <span
        key={index}
        className={index === run ? 'bg-muted underline decoration-dotted underline-offset-4' : undefined}
      >
        {words}
      </span>
    );
  });
}

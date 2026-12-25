export function PassagePreview({ text }: { text: string | undefined }) {
  if (!text) return null;
  return (
    <blockquote
      key={text}
      dir="auto"
      className="max-h-48 overflow-auto border-s-2 border-border ps-3 text-sm leading-relaxed [overflow-wrap:anywhere]"
    >
      {text}
    </blockquote>
  );
}

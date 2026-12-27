import { useRef, useState } from 'react';
import { ArrowDown, ArrowLeft } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Check } from '../controls';
import { ExportPreview } from './export';
import { excerpt, location, savedText } from './highlights';
import type { SavedClip } from './saved';

// An indented Markdown code block keeps both captured syntax and typed notes literal.
function block(text: string) {
  return text
    .split(/\r\n?|\n/)
    .map((line) => '    ' + line)
    .join('\n');
}

export function HighlightCopy({
  item,
  parts,
  webOrigin,
  back,
}: {
  item: SavedClip;
  parts: string[];
  webOrigin: string;
  back: () => void;
}) {
  const output = useRef<HTMLDivElement>(null);
  const [url, includeURL] = useState(false);
  const [chosen, choose] = useState(new Map<number, boolean>());
  const text = savedText(item);
  const marks = item.highlights!;
  const lines = marks
    .filter(({ start }) => chosen.has(start))
    .map((mark) => {
      const heading = '## ' + location(parts, mark.start).label;
      const note = chosen.get(mark.start) ? '\n\nMy annotation\n\n' + block(mark.note) : '';
      return heading + '\n\n' + block(excerpt(text, mark)) + note;
    });
  const source = {
    clip: { ...item, markdown: lines.join('\n\n') },
    include: { url, body: true, note: false },
  };
  return (
    <section className="stack">
      <header className="clip-status row justify-between">
        <Button autoFocus size="sm" variant="ghost" className="ui-control-sm" onClick={back}>
          <ArrowLeft aria-hidden /> Back to reading
        </Button>
        {!!lines.length && (
          <Button
            variant="outline"
            size="sm"
            className="ui-control-sm clip-jump"
            onClick={() => {
              output.current?.querySelector('textarea')?.focus({ preventScroll: true });
              output.current?.scrollIntoView({ block: 'start' });
            }}
          >
            Preview <ArrowDown aria-hidden />
          </Button>
        )}
      </header>
      <div>
        <h1>Copy highlights</h1>
        <strong dir="auto">{item.title}</strong>
        <p>Choose the words and private notes to include with the citation. Check for links in the text.</p>
      </div>
      <div className="clip-composition">
        <div>
          <Check checked={url} set={includeURL}>
            Include the full source URL
          </Check>
          <small dir="ltr">{item.url}</small>
          {marks.map((mark) => (
            <div className="clip-copy-option" key={mark.start}>
              <small>{location(parts, mark.start).label}</small>
              <Check
                checked={chosen.has(mark.start)}
                set={(value) => {
                  const next = new Map(chosen);
                  if (value) next.set(mark.start, false);
                  else next.delete(mark.start);
                  choose(next);
                }}
              >
                <span dir="auto">
                  {excerpt(text, mark)}
                  <span className="sr-only"> · {location(parts, mark.start).label}</span>
                </span>
              </Check>
              {mark.note && (
                <div className="ms-6">
                  {chosen.has(mark.start) && (
                    <Check
                      checked={!!chosen.get(mark.start)}
                      set={(value) => choose(new Map(chosen).set(mark.start, value))}
                    >
                      Include private note<span className="sr-only"> · {location(parts, mark.start).label}</span>
                    </Check>
                  )}
                  <small dir="auto">
                    {!chosen.has(mark.start) && 'Private note · '}
                    {mark.note}
                  </small>
                </div>
              )}
            </div>
          ))}
        </div>
        <div ref={output} className="clip-preview">
          {lines.length ? (
            <ExportPreview sources={[source]} webOrigin={webOrigin} />
          ) : (
            <p>Choose a highlight to preview the Markdown.</p>
          )}
        </div>
      </div>
    </section>
  );
}

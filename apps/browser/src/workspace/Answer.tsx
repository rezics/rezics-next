import type { Excerpt } from '../agent/page';
import type { Turn } from '../agent/ollama';

// Keep the model's text inert. Only the reviewed input determines which
// excerpts exist and which addresses appear next to them.
function references(text: string, count: number) {
  const used = new Set<number>();
  let missing = false;
  for (const match of text.matchAll(/\[([0-9]+)\]/g)) {
    const index = Number(match[1]);
    if (index > 0 && index <= count && String(index) === match[1]) used.add(index);
    else missing = true;
  }
  return { used, missing };
}

export function Answer({ history, model, sources }: { history: Turn[]; model: string; sources: Excerpt[] }) {
  const { answer: text, questions } = history.at(-1)!;
  const { used, missing } = references(text, sources.length);
  return (
    <section className="answer">
      {history.length > 1 && (
        <>
          <details>
            <summary>Earlier questions and answers ({history.length - 1})</summary>
            {history.slice(0, -1).map((turn, index) => (
              <div key={index}>
                {turn.questions.map((q, i) => (
                  <p key={i} dir="auto">
                    <strong>{q}</strong>
                  </p>
                ))}
                <pre className="agent-excerpt" dir="auto">
                  {turn.answer}
                </pre>
              </div>
            ))}
          </details>
          <p dir="auto">
            <strong>{questions[0]}</strong>
          </p>
        </>
      )}
      <div aria-live="polite">
        <h3>
          Answer from <bdi>{model}</bdi>
        </h3>
        <pre className="agent-excerpt" dir="auto">
          {text}
        </pre>
      </div>
      <h3>Check against the original text</h3>
      {missing ? (
        <p className="text-destructive">At least one number in brackets has no matching source.</p>
      ) : !used.size ? (
        <p>No source numbers in brackets were found in this answer.</p>
      ) : (
        <p>Numbers in brackets point to the excerpts below. Check whether each excerpt supports the answer.</p>
      )}
      {sources.map((source, i) => (
        <details key={source.documentId}>
          <summary>
            <strong>[{i + 1}]</strong> <bdi>{source.url}</bdi>
            {used.has(i + 1) && <span>Referenced</span>}
          </summary>
          <pre className="agent-excerpt" dir="auto">
            {source.text}
          </pre>
        </details>
      ))}
    </section>
  );
}

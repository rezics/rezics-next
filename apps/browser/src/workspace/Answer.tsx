import { NativeDisclosure, NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Label } from '@rezics/ui/shadcn/label';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ArrowUpRight, NotebookPen } from 'lucide-react';
import { useState } from 'react';
import { Dialog } from './common';
import { changed, type Site, type Workspace } from './library';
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

export function Answer({
  history,
  model,
  sources,
  busy,
  saved,
  onNote,
}: {
  history: Turn[];
  model: string;
  sources: Excerpt[];
  busy: boolean;
  saved: boolean;
  onNote: () => void;
}) {
  const { answer: text, questions } = history.at(-1)!;
  const { used, missing } = references(text, sources.length);
  return (
    <section className="answer">
      {history.length > 1 && (
        <>
          <NativeDisclosure label={<>Earlier questions and answers ({history.length - 1})</>}>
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
          </NativeDisclosure>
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
      <div className="actions">
        {saved && <span role="status">Note saved</span>}
        <Button type="button" variant="outline" className="ui-control" disabled={busy} onClick={onNote}>
          {saved ? <ArrowUpRight /> : <NotebookPen />}
          {saved ? 'Open note' : 'Save as note'}
        </Button>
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
          <NativeDisclosureSummary>
            <strong>[{i + 1}]</strong> <bdi>{source.url}</bdi>
            {used.has(i + 1) && <span className="reference-status">Referenced</span>}
          </NativeDisclosureSummary>
          <pre className="agent-excerpt" dir="auto">
            {source.text}
          </pre>
        </details>
      ))}
    </section>
  );
}

export function AnswerNote({
  space,
  text,
  urls,
  close,
  save,
}: {
  space: Workspace;
  text: string;
  urls: string[];
  close: () => void;
  save: (name: string, body: string, sources: Site[]) => Promise<void>;
}) {
  const [name, rename] = useState('');
  const [body, edit] = useState(text);
  const [pending, setPending] = useState(false);
  const [selected, select] = useState<string[]>([]);
  const [matches] = useState(() =>
    space.items
      .flatMap((site) => {
        if (site.kind !== 'site') return [];
        const index = urls.indexOf(site.url);
        return index < 0 ? [] : [{ site, number: index + 1 }];
      })
      .sort((a, b) => a.number - b.number),
  );
  const picked = matches.filter(({ site }) => selected.includes(site.id)).map(({ site }) => site);
  const current = new Map(space.items.map((item) => [item.id, item]));
  const stale = new Set(matches.filter(({ site }) => changed(site, current.get(site.id))).map(({ site }) => site.id));
  return (
    <Dialog
      title="Save as note"
      label="Save note"
      close={close}
      disabled={!name.trim() || !body.trim() || selected.some((id) => stale.has(id))}
      save={async (_, event) => {
        if (!event.isTrusted || document.hidden) throw new Error('Review this note in the active tab.');
        setPending(true);
        try {
          await save(name, body, picked);
        } finally {
          setPending(false);
        }
      }}
    >
      <p>
        Saved as plain text in <bdi>{space.name}</bdi>. Anyone using this browser profile can read it.
      </p>
      <Label className="grid gap-2">
        Title
        <Input
          autoComplete="off"
          maxLength={160}
          required
          value={name}
          disabled={pending}
          onChange={(event) => rename(event.target.value)}
        />
      </Label>
      <Label className="grid gap-2">
        Note text
        <Textarea
          className="max-h-[28dvh] overflow-auto"
          rows={5}
          autoComplete="off"
          dir="auto"
          required
          value={body}
          disabled={pending}
          onChange={(event) => edit(event.target.value)}
        />
      </Label>
      <p>Check the answer for private details and quoted text. The reader adds no excerpts or earlier messages.</p>
      {matches.length ? (
        <fieldset disabled={pending}>
          <legend className="font-medium">Saved sources · optional</legend>
          <div className="source-links">
            {matches.map(({ site, number }) => (
              <Label className="grid min-w-0 leading-snug" key={site.id}>
                <Checkbox
                  checked={selected.includes(site.id)}
                  disabled={pending || (stale.has(site.id) && !selected.includes(site.id))}
                  onCheckedChange={(checked) =>
                    select(checked ? [...selected, site.id] : selected.filter((id) => id !== site.id))
                  }
                />
                <span className="grid min-w-0 gap-1">
                  <bdi>
                    [{number}] {site.name}
                  </bdi>
                  <small dir="ltr" className="wrap-anywhere">
                    {site.url}
                  </small>
                  {stale.has(site.id) && (
                    <small className="text-destructive" role="status">
                      {selected.includes(site.id)
                        ? 'Link changed. Uncheck to continue.'
                        : 'Link changed. Reopen to refresh.'}
                    </small>
                  )}
                </span>
              </Label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p>None of these sources are saved in this workspace. You can still save the note text.</p>
      )}
    </Dialog>
  );
}

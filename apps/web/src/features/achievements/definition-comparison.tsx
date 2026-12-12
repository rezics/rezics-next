import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import {
  achievementDefinitionStateLabel,
  isAchievementVersionComparisonInput,
  matchesAchievementVersionComparison,
  type AchievementVersionComparison,
  type AchievementVersionComparisonInput,
} from './contracts';

type ComparisonState =
  | { kind: 'idle' | 'loading' }
  | { kind: 'failed'; message: string }
  | { kind: 'ready'; value: AchievementVersionComparison };

const unavailable = 'Couldn’t compare these versions. Check the key and version numbers and try again.';

function ComparisonResult({ value: { from, to } }: { value: AchievementVersionComparison }) {
  const fields = [
    ['Title', from.title, to.title],
    ['Description', from.description, to.description],
    ['Status', achievementDefinitionStateLabel[from.state], achievementDefinitionStateLabel[to.state]],
    ['First qualifying date (UTC)', from.activeWindow?.startsOn ?? 'Any date', to.activeWindow?.startsOn ?? 'Any date'],
    ['Last qualifying date (UTC)', from.activeWindow?.endsOn ?? 'Any date', to.activeWindow?.endsOn ?? 'Any date'],
    ['Hidden until earned', from.hidden ? 'Yes' : 'No', to.hidden ? 'Yes' : 'No'],
    ['Profile display allowed', from.profileEligible ? 'Yes' : 'No', to.profileEligible ? 'Yes' : 'No'],
    ['Inbox notices allowed', from.inboxEligible ? 'Yes' : 'No', to.inboxEligible ? 'Yes' : 'No'],
    ['Approved posts required', from.approvedPosts, to.approvedPosts],
    ['Adopted catalogue corrections required', from.adoptedCorrections, to.adoptedCorrections],
  ] as const;
  return (
    <div className="mt-4 min-w-0">
      <p className="text-sm font-medium [overflow-wrap:anywhere]" role="status">
        {from.key} · Comparing version {from.version} with version {to.version}
      </p>
      <div
        aria-hidden="true"
        className="mt-3 hidden grid-cols-[minmax(0,9rem)_repeat(2,minmax(0,1fr))] gap-3 text-sm text-muted-foreground sm:grid"
      >
        <span />
        <span>Version {from.version}</span>
        <span>Version {to.version}</span>
      </div>
      <dl className="mt-2 divide-y divide-border border-t border-border text-sm">
        {fields.map(([label, before, after]) => (
          <div
            className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,9rem)_repeat(2,minmax(0,1fr))] sm:gap-3"
            key={label}
          >
            <dt className="flex flex-wrap items-start gap-1.5 font-medium">
              {label}
              {before !== after && <Badge variant="secondary">Changed</Badge>}
            </dt>
            <dd className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
              <span className="block text-xs text-muted-foreground sm:sr-only">Version {from.version}</span>
              {before}
            </dd>
            <dd className="min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere]">
              <span className="block text-xs text-muted-foreground sm:sr-only">Version {to.version}</span>
              {after}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export function AchievementDefinitionComparison({
  compare,
}: {
  compare: (input: AchievementVersionComparisonInput, signal: AbortSignal) => Promise<AchievementVersionComparison>;
}) {
  const heading = useId();
  const [input, setInput] = useState<AchievementVersionComparisonInput>({ key: '', fromVersion: '', toVersion: '' });
  const [state, setState] = useState<ComparisonState>({ kind: 'idle' });
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function change(field: keyof AchievementVersionComparisonInput, value: string) {
    active.current?.abort();
    active.current = null;
    setInput((previous) => ({ ...previous, [field]: value }));
    setState({ kind: 'idle' });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isAchievementVersionComparisonInput(input)) {
      setState({
        kind: 'failed',
        message: 'Enter a definition key and two different versions from 1 to 2,147,483,647.',
      });
      return;
    }
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setState({ kind: 'loading' });
    try {
      const value = await compare(input, controller.signal);
      if (controller.signal.aborted || active.current !== controller) return;
      setState(
        matchesAchievementVersionComparison(input, value)
          ? { kind: 'ready', value }
          : { kind: 'failed', message: unavailable },
      );
    } catch {
      if (!controller.signal.aborted && active.current === controller)
        setState({ kind: 'failed', message: unavailable });
    } finally {
      if (active.current === controller) active.current = null;
    }
  }

  return (
    <section aria-labelledby={heading} className="mt-6 min-w-0 border-t border-border pt-4">
      <h2 className="text-lg font-semibold" id={heading}>
        Compare definition versions
      </h2>
      <form
        className="mt-3 grid min-w-0 grid-cols-2 gap-3 sm:max-w-lg sm:grid-cols-[minmax(0,1fr)_repeat(2,minmax(0,7rem))]"
        onSubmit={(event) => void submit(event)}
      >
        <label className="col-span-2 grid min-w-0 gap-1.5 text-sm font-medium sm:col-span-1">
          Definition key
          <Input
            autoComplete="off"
            maxLength={48}
            required
            value={input.key}
            onChange={(event) => change('key', event.target.value)}
          />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">
          From version
          <Input
            inputMode="numeric"
            maxLength={10}
            required
            value={input.fromVersion}
            onChange={(event) => change('fromVersion', event.target.value)}
          />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">
          To version
          <Input
            inputMode="numeric"
            maxLength={10}
            required
            value={input.toVersion}
            onChange={(event) => change('toVersion', event.target.value)}
          />
        </label>
        <Button className="ui-control col-span-full w-fit" disabled={state.kind === 'loading'} type="submit" variant="outline">
          Compare
        </Button>
      </form>
      {state.kind === 'loading' && (
        <p className="mt-3 text-sm text-muted-foreground" role="status">
          Comparing versions…
        </p>
      )}
      {state.kind === 'failed' && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {state.message}
        </p>
      )}
      {state.kind === 'ready' && <ComparisonResult value={state.value} />}
    </section>
  );
}

import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ArrowDown, ArrowUp, Columns2, Eraser, FolderOpen, X } from 'lucide-react';
import {
  Component,
  lazy,
  Suspense,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { m } from '../../paraglide/messages.js';
import { useAudioPair } from './audio/pair';
import { acceptsFile, comparisonTools, toolHref, toolNames, tools, type Settings, type Tool } from './catalogue';
import type { Preset } from './particles/profile';
import type { PreviewReference } from './selection';

// Browser-only engines are independent chunks. The surrounding Subject and file controls survive an engine failure.
const engines = {
  model: lazy(() => import('./model')),
  image: lazy(() => import('./image')),
  audio: lazy(() => import('./audio')),
  particles: lazy(() => import('./particles')),
};
type Workspace = {
  tool: Tool;
  locale: string;
  settings?: Settings | undefined;
  reference?: PreviewReference | undefined;
  startEmpty?: boolean;
};

// Only the built-in sample passes null to an engine. An empty picker has no engine.
type Source = File | 'sample' | undefined;
function focusPicker(button: HTMLButtonElement | null, block: ScrollLogicalPosition = 'start') {
  button?.focus({ preventScroll: true });
  // Keep the pane name, jump target and accepted formats together, including when B is still empty.
  button?.closest('[data-slot="asset-picker"]')?.scrollIntoView({ block, inline: 'nearest' });
}

class EngineBoundary extends Component<{ children: ReactNode; locale: string }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <p role="alert">{m.asset_tool_failed({}, { locale: this.props.locale as never })}</p>
    ) : (
      this.props.children
    );
  }
}

function Preview({
  tool,
  locale,
  settings,
  reference,
  side,
  trigger,
  other,
  startEmpty,
  onSelection,
  audioPair,
}: {
  onSelection?: (selected: boolean) => void;
  audioPair?: ReturnType<typeof useAudioPair> | undefined;
  trigger: RefObject<HTMLButtonElement | null>;
  other: RefObject<HTMLButtonElement | null>;
  side: 'A' | 'B' | undefined;
} & Workspace) {
  const [mounted, setMounted] = useState(false);
  const [source, setSource] = useState<{ input: Source; tool: Tool; revision: number }>({
    input: startEmpty ? undefined : 'sample',
    tool,
    revision: 0,
  });
  const { input } = source;
  const Engine = engines[source.tool];
  const [invalid, setInvalid] = useState(false);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const jump = useRef<HTMLButtonElement>(null);
  const instructions = useId();
  const o = { locale: locale as never };
  const choices = side === 'B' ? comparisonTools(tool) : [tool];
  const label = !input && choices.length > 1 ? m.asset_tool_visual({}, o) : tools[source.tool].label({}, o);
  const extensions = choices.flatMap((choice) => tools[choice].extensions.map((ext) => '.' + ext));
  const limit = tool === 'particles' ? '64 KiB' : '32 MiB';
  useEffect(() => setMounted(true), []);
  useLayoutEffect(() => {
    if (side !== 'B') return;
    if (!input) focusPicker(trigger.current, 'nearest');
    else if (jump.current?.offsetWidth) focusPicker(trigger.current);
  }, [input, side, trigger]);
  function open(file: Source) {
    const next = file && file !== 'sample' ? choices.find((choice) => acceptsFile(choice, file)) : tool;
    if (!next) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSource((current) => ({ input: file, tool: next, revision: current.revision + 1 }));
    onSelection?.(file !== undefined);
  }
  const loading = (
    <p role="status" className="py-10 text-center text-sm text-muted-foreground">
      {m.asset_tool_loading({}, o)}
    </p>
  );
  return (
    <section
      className={cn(
        'min-w-0 space-y-3',
        // Reserve the stacked preview while its reader loads, so B can scroll above the phone navigation.
        side === 'B' && input && '@max-[56rem]:min-h-[calc(100svh-4rem-var(--bottom-nav-height,0px))]',
      )}
      aria-label={side ? label + ' ' + side : label}
    >
      <div
        data-slot="asset-picker"
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 py-2',
          side === 'A'
            ? 'scroll-mt-32 in-data-[slot=dialog-content]:scroll-mt-16'
            : 'scroll-mt-16 scroll-mb-[var(--bottom-nav-height,0px)] in-data-[slot=dialog-content]:scroll-mt-0',
          !input && 'justify-center rounded-xl border border-dashed px-3 py-8 text-center',
          dragging && 'border-primary bg-accent',
        )}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
            setDragging(true);
          }
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const list = e.dataTransfer.files;
          if (list.length === 1 && list[0]) open(list[0]);
          else setInvalid(true);
        }}
      >
        {(side || input) && (
          <div className="flex w-full items-center gap-2 text-start">
            <span className="min-w-0 flex-1 wrap-anywhere text-sm font-medium" aria-live="polite">
              {side && (
                <strong className="block">
                  {side} · {label}
                </strong>
              )}
              {input === 'sample'
                ? m.asset_tool_sample({}, o)
                : input && (
                    <>
                      <bdi>{input.name}</bdi>{' '}
                      <bdi dir="ltr" className="ms-2 text-xs text-muted-foreground">
                        {input.size.toLocaleString(locale)} B
                      </bdi>
                    </>
                  )}
            </span>
            {side && (
              <Button
                ref={jump}
                className="min-h-11 min-w-11 @min-[56rem]:hidden"
                type="button"
                variant="outline"
                size="sm"
                onClick={() => focusPicker(other.current)}
              >
                {side === 'A' ? <ArrowDown aria-hidden /> : <ArrowUp aria-hidden />}
                {m.asset_tool_jump({ pane: side === 'A' ? 'B' : 'A' }, o)}
              </Button>
            )}
          </div>
        )}
        <input
          hidden
          type="file"
          ref={picker}
          accept={extensions.join(',')}
          aria-label={m.asset_tool_file({}, o)}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (file) open(file);
          }}
        />
        <Button
          type="button"
          size="sm"
          variant={input ? 'outline' : 'default'}
          className="min-h-11"
          ref={trigger}
          aria-describedby={instructions}
          onClick={() => picker.current?.click()}
        >
          <FolderOpen aria-hidden />
          {m.asset_tool_file({}, o)}
        </Button>
        {input && input !== 'sample' && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={() => {
              open(undefined);
              trigger.current?.focus();
            }}
          >
            <Eraser aria-hidden />
            {m.asset_tool_clear({}, o)}
          </Button>
        )}
        {!input && side !== 'B' && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            onClick={() => {
              open('sample');
              trigger.current?.focus();
            }}
          >
            {m.asset_tool_reset({}, o)}
          </Button>
        )}
        <p className="w-full text-xs text-muted-foreground" id={instructions}>
          <bdi dir="ltr">
            {extensions.join(' · ')} · {limit}
          </bdi>
        </p>
        {invalid && (
          <p className="w-full text-sm text-destructive" role="alert">
            {m.asset_tool_invalid({}, o)}
          </p>
        )}
      </div>
      {audioPair?.summary && (
        <div className="@min-[56rem]:hidden" role={side === 'B' ? 'status' : undefined}>
          {audioPair.summary}
        </div>
      )}
      {input && (
        <EngineBoundary key={source.revision} locale={locale}>
          <Suspense fallback={loading}>
            {mounted ? (
              <Engine
                locale={locale}
                side={side}
                file={input === 'sample' ? null : input}
                onSamples={side && !invalid ? audioPair?.[side] : undefined}
                difference={audioPair?.cue}
                settings={settings}
                reference={input !== 'sample' && reference?.tool === source.tool ? reference : undefined}
              />
            ) : (
              loading
            )}
          </Suspense>
        </EngineBoundary>
      )}
    </section>
  );
}

/** Use a file that is already present in this browser, without a picker or a demo fallback. */
export function FilePreview({ tool, file, locale }: { tool: Tool; file: File; locale: string }) {
  if (!acceptsFile(tool, file)) return null;
  return <PreviewEngine tool={tool} file={file} locale={locale} />;
}

type Sample = { tool: Tool; locale: string; particlePreset?: Preset | undefined };

/** Only authored demo entries use a built-in sample. A failed file never falls back to one. */
export function ToolSample(props: Sample) {
  return <PreviewEngine {...props} file={null} />;
}

function PreviewEngine({ tool, file, locale, particlePreset }: Sample & { file: File | null }) {
  const Engine = engines[tool];
  return (
    <div className="@container min-w-0">
      <EngineBoundary locale={locale}>
        <Suspense fallback={<p role="status">{m.asset_tool_loading({}, { locale: locale as never })}</p>}>
          <Engine locale={locale} file={file} particlePreset={particlePreset} />
        </Suspense>
      </EngineBoundary>
    </div>
  );
}

export function ToolNavigation({ tool, locale }: { tool: Tool; locale: string }) {
  return (
    <nav className="flex flex-wrap gap-2" aria-label={m.asset_tool_all()}>
      {toolNames.map((key) => {
        const { icon: Icon, label } = tools[key];
        return (
          <a
            key={key}
            className={buttonVariants({ variant: key === tool ? 'default' : 'outline' })}
            href={toolHref(locale, key)}
            aria-current={key === tool ? 'page' : undefined}
          >
            <Icon aria-hidden />
            {label()}
          </a>
        );
      })}
    </nav>
  );
}

export function ToolWorkspace(props: Workspace) {
  const { locale } = props;
  const o = { locale: locale as never };
  const add = comparisonTools(props.tool).length > 1 ? m.asset_tool_compare_visual({}, o) : m.asset_tool_compare({}, o);
  const first = useRef<HTMLButtonElement>(null);
  const second = useRef<HTMLButtonElement>(null);
  const [compare, setCompare] = useState(false);
  const [selected, setSelected] = useState(!props.startEmpty);
  const pair = useAudioPair(locale);
  const audioPair = compare && props.tool === 'audio' ? pair : undefined;
  return (
    <div className="@container min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">{m.asset_tool_local({}, o)}</p>
        {(selected || compare) && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere"
            aria-expanded={compare}
            onClick={() => setCompare(!compare)}
          >
            {compare ? <X aria-hidden /> : <Columns2 aria-hidden />}
            {compare ? m.asset_tool_single({}, o) : add}
          </Button>
        )}
      </div>
      {audioPair?.summary && (
        <div role="status" className="@max-[56rem]:hidden">
          {audioPair.summary}
        </div>
      )}
      <div className={cn('grid min-w-0 grid-cols-1 gap-6', compare && '@min-[56rem]:grid-cols-2')}>
        <Preview
          onSelection={setSelected}
          trigger={first}
          other={second}
          {...props}
          side={compare ? 'A' : undefined}
          audioPair={audioPair}
        />
        {compare && (
          <Preview
            startEmpty
            trigger={second}
            other={first}
            tool={props.tool}
            locale={locale}
            side="B"
            audioPair={audioPair}
          />
        )}
      </div>
    </div>
  );
}

import { Button } from '@rezics/ui/shadcn/button';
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
import { acceptsFile, tools, type Settings, type Tool } from './catalogue';

// Browser-only engines are independent chunks. The surrounding Subject and file controls survive an engine failure.
const engines = {
  model: lazy(() => import('./model')),
  image: lazy(() => import('./image')),
  audio: lazy(() => import('./audio')),
  particles: lazy(() => import('./particles')),
};
type Workspace = { tool: Tool; locale: string; settings?: Settings | undefined; startEmpty?: boolean };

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
  side,
  trigger,
  other,
  startEmpty,
  onSelection,
}: {
  onSelection?: (selected: boolean) => void;
  trigger: RefObject<HTMLButtonElement | null>;
  other: RefObject<HTMLButtonElement | null>;
  side: 'A' | 'B' | undefined;
} & Workspace) {
  const Engine = engines[tool];
  const [mounted, setMounted] = useState(false);
  const [source, setSource] = useState<{ input: Source; revision: number }>({
    input: startEmpty ? undefined : 'sample',
    revision: 0,
  });
  const { input } = source;
  const [invalid, setInvalid] = useState(false);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const instructions = useId();
  const o = { locale: locale as never };
  const extensions = tools[tool].extensions.map((ext) => '.' + ext);
  const limit = tool === 'particles' ? '64 KiB' : '32 MiB';
  useEffect(() => setMounted(true), []);
  function open(file: Source) {
    if (file && file !== 'sample' && !acceptsFile(tool, file)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSource((current) => ({ input: file, revision: current.revision + 1 }));
    onSelection?.(file !== undefined);
  }
  const loading = (
    <p role="status" className="py-10 text-center text-sm text-muted-foreground">
      {m.asset_tool_loading({}, o)}
    </p>
  );
  return (
    <section className="min-w-0 space-y-3" aria-label={[tools[tool].label({}, o), side].join(' ').trim()}>
      <div
        data-slot="asset-picker"
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 py-2',
          side === 'A'
            ? 'scroll-mt-32 in-data-[slot=dialog-content]:scroll-mt-16'
            : 'scroll-mt-16 in-data-[slot=dialog-content]:scroll-mt-0',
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
            {side && <strong className="text-sm">{side}</strong>}
            <span className="min-w-0 flex-1 wrap-anywhere text-sm font-medium" aria-live="polite">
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
      {input && (
        <EngineBoundary key={source.revision} locale={locale}>
          <Suspense fallback={loading}>
            {mounted ? (
              <Engine locale={locale} file={input === 'sample' ? null : input} settings={settings} />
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
  const Engine = engines[tool];
  return (
    <div className="@container min-w-0">
      <EngineBoundary locale={locale}>
        <Suspense fallback={<p role="status">{m.asset_tool_loading({}, { locale: locale as never })}</p>}>
          <Engine locale={locale} file={file} />
        </Suspense>
      </EngineBoundary>
    </div>
  );
}

export function ToolWorkspace(props: Workspace) {
  const { locale } = props;
  const o = { locale: locale as never };
  const first = useRef<HTMLButtonElement>(null);
  const second = useRef<HTMLButtonElement>(null);
  const [compare, setCompare] = useState(false);
  const [selected, setSelected] = useState(!props.startEmpty);
  useLayoutEffect(() => {
    if (compare) focusPicker(second.current, 'nearest');
  }, [compare]);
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
            {compare ? m.asset_tool_single({}, o) : m.asset_tool_compare({}, o)}
          </Button>
        )}
      </div>
      <div className={cn('grid min-w-0 grid-cols-1 gap-6', compare && '@min-[56rem]:grid-cols-2')}>
        <Preview onSelection={setSelected} trigger={first} other={second} {...props} side={compare ? 'A' : undefined} />
        {compare && <Preview startEmpty trigger={second} other={first} tool={props.tool} locale={locale} side="B" />}
      </div>
    </div>
  );
}

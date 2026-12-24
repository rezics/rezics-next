import { Button } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { Columns2, FolderOpen, RotateCcw } from 'lucide-react';
import { Component, lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { acceptsFile, tools, type Settings, type Tool } from './catalogue';

// Browser-only engines are independent chunks. The surrounding Subject and file controls survive an engine failure.
const engines = {
  model: lazy(() => import('./model')),
  image: lazy(() => import('./image')),
  audio: lazy(() => import('./audio')),
  particles: lazy(() => import('./particles')),
};
type Workspace = { tool: Tool; locale: string; settings?: Settings | undefined };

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
}: {
  trigger: RefObject<HTMLButtonElement | null>;
  other: RefObject<HTMLButtonElement | null>;
  side: 'A' | 'B' | undefined;
} & Workspace) {
  const Engine = engines[tool];
  const [mounted, setMounted] = useState(false);
  const [source, setSource] = useState<{ file: File | null; revision: number }>({ file: null, revision: 0 });
  const [invalid, setInvalid] = useState(false);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const instructions = useId();
  const o = { locale: locale as never };
  const extensions = tools[tool].extensions.map((ext) => '.' + ext);
  const limit = tool === 'particles' ? '64 KiB' : '32 MiB';
  useEffect(() => setMounted(true), []);
  function open(file: File | null) {
    if (file && !acceptsFile(tool, file)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSource((current) => ({ file, revision: current.revision + 1 }));
  }
  const loading = (
    <p role="status" className="py-10 text-center text-sm text-muted-foreground">
      {m.asset_tool_loading({}, o)}
    </p>
  );
  return (
    <section className="min-w-0 space-y-3" aria-label={[tools[tool].label({}, o), side].join(' ').trim()}>
      <div
        className={cn(
          'flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 border-y border-dashed py-3',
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
        {side && (
          <div className="flex w-full items-center gap-2">
            <strong className="text-sm">{side}</strong>
            <span className="min-w-0 flex-1 wrap-anywhere text-sm font-medium" aria-live="polite">
              <bdi>{source.file?.name ?? m.asset_tool_sample({}, o)}</bdi>
            </span>
            <Button
              className="@min-[56rem]:hidden"
              type="button"
              variant="outline"
              size="sm"
              aria-label={tools[tool].label({}, o) + ' ' + (side === 'A' ? 'B' : 'A')}
              onClick={() => {
                other.current?.focus({ preventScroll: true });
                other.current?.scrollIntoView({ block: 'center' });
              }}
            >
              <Columns2 aria-hidden />
              {side === 'A' ? 'B' : 'A'}
            </Button>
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
          variant="outline"
          ref={trigger}
          aria-describedby={instructions}
          onClick={() => picker.current?.click()}
        >
          <FolderOpen aria-hidden />
          {m.asset_tool_file({}, o)}
        </Button>
        {!side && (
          <span className="min-w-0 flex-1 basis-32 text-sm font-medium wrap-anywhere" aria-live="polite">
            <bdi>{source.file?.name ?? m.asset_tool_sample({}, o)}</bdi>
          </span>
        )}
        {source.file && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              open(null);
              trigger.current?.focus();
            }}
          >
            <RotateCcw aria-hidden />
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
      <EngineBoundary key={source.revision} locale={locale}>
        <Suspense fallback={loading}>
          {mounted ? <Engine locale={locale} file={source.file} settings={settings} /> : loading}
        </Suspense>
      </EngineBoundary>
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
  return (
    <div className="@container min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground">{m.asset_tool_local({}, o)}</p>
        <Button type="button" variant="outline" size="sm" aria-pressed={compare} onClick={() => setCompare(!compare)}>
          <Columns2 aria-hidden />
          {compare ? m.asset_tool_single({}, o) : m.asset_tool_compare({}, o)}
        </Button>
      </div>
      <div className={cn('grid min-w-0 grid-cols-1 gap-6', compare && '@min-[56rem]:grid-cols-2')}>
        <Preview trigger={first} other={second} {...props} side={compare ? 'A' : undefined} />
        {compare && <Preview trigger={second} other={first} tool={props.tool} locale={locale} side="B" />}
      </div>
    </div>
  );
}

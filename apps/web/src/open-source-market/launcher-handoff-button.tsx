import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useEffect, useRef, useState } from 'react';
import { useOperation } from '../kernel/exposure';
import { m } from '../paraglide/messages.js';
import { useSession } from '../session/query';
import { prepareLauncherHandoff } from './launcher-handoff';

type Props = {
  subjectId: string;
  packageId: string;
  releaseId: string;
  version: string;
  locale: string;
  build?: string;
};

export function LauncherHandoffButton(props: Props) {
  const admitted = useOperation('launcher.create_handoff');
  const { state, subject, csrfToken } = useSession();
  if (!admitted || state !== 'signed-in' || !subject || !csrfToken) return null;
  const { subjectId, packageId, releaseId, version } = props;
  return (
    <LauncherHandoffControl
      key={JSON.stringify([subject, csrfToken, subjectId, packageId, releaseId, version, props.build])}
      {...props}
      viewer={subject}
      csrfToken={csrfToken}
    />
  );
}

function LauncherHandoffControl({
  locale,
  viewer,
  csrfToken,
  ...release
}: Props & { viewer: string; csrfToken: string }) {
  const o = { locale: locale as never };
  const [state, setState] = useState<{ kind: 'idle' | 'preparing' | 'unavailable' } | { kind: 'ready'; href: string }>({
    kind: 'idle',
  });
  const request = useRef<AbortController>(null);
  const launch = useRef<HTMLAnchorElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (state.kind === 'ready') launch.current?.focus();
  }, [state.kind]);

  async function prepare() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setState({ kind: 'preparing' });
    const result = await prepareLauncherHandoff({
      data: { ...release, viewer },
      headers: { 'X-CSRF-Token': csrfToken },
      signal: controller.signal,
    }).catch(() => ({ state: 'unavailable' }) as const);
    if (controller.signal.aborted) return;
    setState(result.state === 'ready' ? { kind: 'ready', href: result.href } : { kind: 'unavailable' });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {state.kind === 'ready' && (
        <a
          ref={launch}
          className={buttonVariants({ size: 'sm', className: 'ui-control-sm' })}
          href={state.href}
          rel="noreferrer"
        >
          {m.launcher_handoff_open({}, o)}
        </a>
      )}
      <Button
        className="ui-control-sm"
        type="button"
        size="sm"
        variant={state.kind === 'ready' ? 'outline' : 'default'}
        disabled={state.kind === 'preparing'}
        onClick={() => void prepare()}
      >
        {state.kind === 'ready'
          ? m.launcher_handoff_refresh({}, o)
          : state.kind === 'preparing'
            ? m.launcher_handoff_preparing({}, o)
            : m.launcher_handoff_prepare({}, o)}
      </Button>
      {state.kind === 'ready' && (
        <p className="w-full text-sm text-muted-foreground">{m.launcher_handoff_retry({}, o)}</p>
      )}
      {state.kind === 'unavailable' && (
        <p className="text-sm text-muted-foreground" role="status">
          {m.launcher_handoff_unavailable({}, o)}
        </p>
      )}
    </div>
  );
}

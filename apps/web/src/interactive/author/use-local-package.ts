import { buildInteractiveWeb, type InteractiveWebPackage } from '@rezics/interactive-web';
import type { InteractiveUpload } from '@rezics/operations/interactive-post';
import { useEffectEvent, useLayoutEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { BuildResult } from './build.worker';
import { buildInput, type Workspace } from './source';

type Local = { source: Workspace; error?: string; fallback?: boolean } | { build: InteractiveWebPackage; key: string };

export function useLocalPackage(signal: AbortSignal, paused: boolean, upload: InteractiveUpload | undefined) {
  const [local, set] = useState<Local>();
  const source = local && 'source' in local ? local.source : undefined;
  const error = local && 'source' in local ? local.error : undefined;
  const prepared = local && 'build' in local ? local : undefined;
  function accept(result: BuildResult) {
    if (!source || signal.aborted) return;
    if ('error' in result)
      return set({ source, error: result.error || m.interactive_author_error(), fallback: !result.error });
    const { build } = result;
    if (
      upload &&
      (upload.source.sha256 !== build.manifest.source.sha256 || upload.output.sha256 !== build.manifest.output.sha256)
    )
      return set({ source, error: m.interactive_author_reselect() });
    set({ build, key: crypto.randomUUID() });
  }
  const finish = useEffectEvent(accept);
  useLayoutEffect(() => {
    if (!source || paused || error || signal.aborted) return;
    let worker: Worker | undefined;
    let closed = false;
    let timer: number;
    function retire() {
      closed = true;
      window.clearTimeout(timer);
      worker?.terminate();
      signal.removeEventListener('abort', retire);
    }
    function complete(result: BuildResult) {
      if (closed) return;
      retire();
      finish(result);
    }
    const failed = () => complete({ error: '' });
    const large = 'files' in source || source.html.length + source.css.length + source.js.length > 128 * 1024;
    timer = window.setTimeout(
      () => {
        try {
          worker = new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' });
          timer = window.setTimeout(failed, 30000);
          worker.onerror = worker.onmessageerror = failed;
          worker.onmessage = ({ data }: MessageEvent<BuildResult>) => complete(data);
          worker.postMessage(source);
        } catch {
          failed();
        }
      },
      large ? 1200 : 500,
    );
    signal.addEventListener('abort', retire, { once: true });
    return retire;
  }, [source, paused, error, signal]);
  return {
    prepared,
    error,
    checking: !!source && !error && !paused,
    prepare: (draft?: Workspace) =>
      set(draft && ('files' in draft || draft.html || draft.css || draft.js) ? { source: draft } : undefined),
    // A host without worker support can still prepare this exact selection on request.
    fallback:
      local && 'source' in local && local.fallback
        ? async (attempt: AbortSignal) => {
            const build = await buildInteractiveWeb(buildInput(local.source));
            if (!attempt.aborted) accept({ build });
          }
        : undefined,
  };
}

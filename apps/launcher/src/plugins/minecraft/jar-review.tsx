import { Dialog, DialogContent, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Identifier } from '../../renderer/identifier';
import { FabricRequirements } from './fabric-requirements';
import {
  minecraftLoaderNames,
  minecraftLoaderVersion,
  type MinecraftJarDesktopApi,
  type MinecraftJarReview,
  type MinecraftSelection,
} from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { Failure, Pending, useAction } from '../../renderer/actions';

function JarFacts({ review }: { review: MinecraftJarReview }) {
  const { replaced } = review;
  return (
    <div className="grid min-w-0 gap-2 wrap-anywhere">
      <strong>
        <bdi>{review.title}</bdi> · <bdi>{review.version}</bdi>
      </strong>
      <dl className="grid min-w-0 gap-2">
        <div>
          <dt className="muted">Destination</dt>
          <dd>
            <bdi>{review.instanceName}</bdi>
          </dd>
          <dd>
            Minecraft {review.gameVersion} · {minecraftLoaderNames[review.loader]} {review.loaderVersion}
          </dd>
        </div>
        <div>
          <dt className="muted">Mod IDs</dt>
          <dd>{review.jarIds.join(', ')}</dd>
        </div>
        <div>
          <dt className="muted">Selected JAR · {review.size.toLocaleString()} bytes</dt>
          <dd>
            <bdi>{review.sourceName}</bdi>
          </dd>
        </div>
        <div>
          <dt className="sr-only">Verification</dt>
          <dd>
            <NativeDisclosure label="Verify destination and SHA-256">
              <p>
                Installation <Identifier value={review.instanceId} full label="Installation" />
              </p>
              <p>
                SHA-256 <Identifier value={review.sha256} full label="SHA-256" />
              </p>
            </NativeDisclosure>
          </dd>
        </div>
        <div>
          <dt className="muted">Managed copy · Enabled after import</dt>
          <dd>
            <code>{review.fileName}</code>
          </dd>
        </div>
      </dl>
      <FabricRequirements info={review.fabric} />
      {replaced && (
        <section className="grid gap-1 rounded-md border p-3">
          <strong>Replace local mod</strong>
          <p>
            <bdi>{replaced.title}</bdi> · <bdi>{replaced.version}</bdi> · {replaced.enabled ? 'Enabled' : 'Disabled'}
          </p>
          <p>Previous IDs · {replaced.jarIds.join(', ') || 'Unknown'}</p>
          <code>{replaced.fileName}</code>
          {replaced.file ? (
            <p>
              Previous file · {replaced.file.size.toLocaleString()} bytes · SHA-256{' '}
              <code className="select-text text-xs">{replaced.file.sha256}</code>
            </p>
          ) : (
            <p>The previous JAR is missing.</p>
          )}
          {!replaced.enabled && <p>Replacing this disabled mod enables the new version.</p>}
        </section>
      )}
      {review.conflicts.length > 0 ? (
        <div role="alert" className="text-destructive">
          <strong>Resolve conflicts before importing</strong>
          <ul className="list-disc pl-4">
            {review.conflicts.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        </div>
      ) : (
        <p>No known conflicts with the checked files and managed requirements.</p>
      )}
      {review.uncheckedFiles.length > 0 && (
        <p>Could not check these active files · {review.uncheckedFiles.join(', ')}</p>
      )}
      <p>
        Check game compatibility and required mods separately. Local JARs can run code with your permissions when you
        play.
      </p>
    </div>
  );
}

export function MinecraftJarImport({
  trigger,
  api,
  instanceId,
  instanceName,
  minecraft,
  locked,
  close,
  installed,
}: {
  api: MinecraftJarDesktopApi;
  instanceId: string;
  instanceName: string;
  minecraft: MinecraftSelection;
  locked: boolean;
  trigger: RefObject<HTMLButtonElement | null>;
  close: () => void;
  installed: (review: MinecraftJarReview) => void;
}) {
  const permission = useId();
  const request = useRef<string | undefined>(undefined);
  const [review, setReview] = useState<MinecraftJarReview>();
  const [allowed, setAllowed] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const action = useAction();
  const cancel = useAction();
  const blocked = locked || action.pending || cancel.pending;
  useEffect(
    () => () => {
      const id = request.current;
      request.current = undefined;
      if (id) void api.cancelMinecraftJar(id).catch(() => {});
    },
    [api],
  );

  async function choose() {
    const id = crypto.randomUUID();
    request.current = id;
    setReview(undefined);
    setAllowed(false);
    try {
      const result = await api.previewMinecraftJar(instanceId, id);
      if (id !== request.current) return;
      if (!result) {
        request.current = undefined;
        return;
      }
      if (
        result.instanceId !== instanceId ||
        result.instanceName !== instanceName ||
        result.gameVersion !== minecraft.version ||
        result.loader !== minecraft.loader ||
        result.loaderVersion !== minecraftLoaderVersion(minecraft)
      ) {
        await api.cancelMinecraftJar(id);
        throw new Error('The instance changed. Refresh the game and choose the JAR again.');
      }
      setReview(result);
    } catch (error) {
      if (request.current === id) request.current = undefined;
      throw error;
    }
  }

  async function stop() {
    const id = request.current;
    if (id) {
      const stopped = await api.cancelMinecraftJar(id);
      if (id !== request.current) return;
      if (!stopped && review && action.pending) {
        setFinishing(true);
        return;
      }
    }
    request.current = undefined;
    close();
  }

  async function confirm() {
    const id = request.current;
    if (!id || !review || !allowed || blocked || review.conflicts.length) return;
    try {
      const completed = await api.confirmMinecraftJar(instanceId, review.token, allowed);
      if (id !== request.current) return;
      if (completed) installed(review);
      else close();
    } finally {
      if (id === request.current) {
        request.current = undefined;
        setReview(undefined);
        setAllowed(false);
        setFinishing(false);
      }
    }
  }

  return (
    <Dialog
      open
      disablePointerDismissal
      onOpenChange={(open) => {
        if (!open && !cancel.pending && !finishing) void cancel.run(stop);
      }}
    >
      <DialogContent
        showCloseButton={false}
        finalFocus={trigger}
        className="max-h-[calc(100dvh-2rem)] gap-3 overflow-y-auto sm:max-w-xl"
      >
        <DialogTitle className="leading-snug wrap-anywhere">
          {review ? (
            'Review local mod'
          ) : (
            <>
              Import a local mod into <bdi>{instanceName}</bdi>
            </>
          )}
        </DialogTitle>
        {!review && <p>Choose a trusted JAR to inspect its IDs, file hash and changes before installation.</p>}
        {review && (
          <>
            <JarFacts review={review} />
            {!review.conflicts.length && (
              <Field orientation="horizontal">
                <Checkbox id={permission} disabled={blocked} checked={allowed} onCheckedChange={setAllowed} />
                <FieldLabel htmlFor={permission}>I trust this JAR and allow it to run code when I play.</FieldLabel>
              </Field>
            )}
          </>
        )}
        <Failure error={action.error} />
        <Failure error={cancel.error} />
        {action.pending && (
          <Pending>
            {finishing
              ? 'Finishing installation…'
              : review
                ? 'Verifying and installing the JAR…'
                : 'Waiting for a JAR and checking it…'}
          </Pending>
        )}
        <div className="actions">
          {review && (
            <Button
              disabled={blocked || !allowed || !!review.conflicts.length}
              onClick={() => void action.run(confirm)}
            >
              Install and enable
            </Button>
          )}
          <Button variant={review ? 'outline' : 'default'} disabled={blocked} onClick={() => void action.run(choose)}>
            {review ? 'Choose another JAR' : 'Choose JAR'}
          </Button>
          <Button variant="ghost" disabled={cancel.pending || finishing} onClick={() => void cancel.run(stop)}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

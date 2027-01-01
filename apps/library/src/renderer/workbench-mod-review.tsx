import type { ModAction, ModReview } from '@rezics/launcher-contract';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Badge } from '@rezics/ui/shadcn/badge';
import { Button } from '@rezics/ui/shadcn/button';
import { useEffect, useRef } from 'react';

function Configuration({ title, value }: { title: string; value: string }) {
  return (
    <div className="grid min-w-0 content-start gap-1">
      <h4 className="text-sm font-semibold">{title}</h4>
      <pre dir="ltr" className="max-h-52 overflow-auto bg-muted p-2 text-xs">
        {value
          ? value.replace(/[\u202a-\u202e\u2066-\u2069]/gu, (char) => '\\u' + char.charCodeAt(0).toString(16))
          : '(empty)'}
      </pre>
    </div>
  );
}

const bytes = new Intl.NumberFormat(undefined, { style: 'unit', unit: 'byte', unitDisplay: 'long' });

function ImportedFiles({ review }: { review: ModReview }) {
  const files = review.imports;
  if (!files?.length) return null;
  const active = new Set(review.mods.filter((mod) => mod.enabled).map((mod) => mod.name));
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  return (
    <div className="grid min-w-0 gap-2">
      <div className="section-heading">
        <h4 className="text-sm font-semibold">New files</h4>
        <span className="muted">{bytes.format(total)} total</span>
      </div>
      <ul aria-label="Files to import" className="rows max-h-56 overflow-auto pr-2">
        {files.map(({ name, directory, bytes: size }) => {
          const enabled = active.has(name);
          return (
            <li key={name} className="row-item row-content">
              <div className="row-text">
                <strong>
                  <bdi>
                    {directory && directory + '/'}
                    {name}
                  </bdi>
                </strong>
                <span className="muted">{bytes.format(size)}</span>
              </div>
              <Badge variant={enabled ? 'secondary' : 'outline'}>
                {enabled ? 'Starts enabled' : 'Starts disabled'}
              </Badge>
            </li>
          );
        })}
      </ul>
      <NativeDisclosure label="SHA-256 checksums">
        <dl className="grid max-h-48 min-w-0 gap-2 overflow-auto">
          {files.map(({ name, sha256 }) => (
            <div key={name}>
              <dt>
                <bdi>{name}</bdi>
              </dt>
              <dd>
                <code className="select-text text-xs">{sha256}</code>
              </dd>
            </div>
          ))}
        </dl>
      </NativeDisclosure>
      <p className="muted">Only import mods from sources you trust. The game may run their code.</p>
    </div>
  );
}

function headline(change: ModAction | undefined) {
  if (!change) return 'Review mod import';
  if (change.action === 'order') return 'Apply the complete mod order?';
  if (change.action === 'restore') return 'Restore the previous configuration?';
  if (change.action === 'toggle') return (change.enabled ? 'Enable ' : 'Disable ') + change.name + '?';
  return 'Move ' + change.name + ' ' + change.direction + '?';
}

export function ChangeReview({
  review,
  action,
  pending,
  apply,
  cancel,
}: {
  review: ModReview;
  action: ModAction | undefined;
  pending: boolean;
  apply: () => void;
  cancel: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const enabled = review.mods.filter((mod) => mod.enabled);
  return (
    <section
      aria-label="Review mod changes"
      className="grid min-w-0 gap-3 border-t border-border pt-3 wrap-anywhere"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !pending) {
          event.stopPropagation();
          cancel();
        }
      }}
    >
      <div className="grid min-w-0 gap-1">
        <h3 tabIndex={-1} ref={title}>
          {headline(action)}
        </h3>
        {review.rename ? (
          <>
            <dl className="grid gap-1 text-sm">
              <div>
                <dt className="muted">Current file</dt>
                <dd>
                  <bdi>
                    {review.rename.directory}/{review.rename.from}
                  </bdi>
                </dd>
              </div>
              <div>
                <dt className="muted">After applying</dt>
                <dd>
                  <bdi>
                    {review.rename.directory}/{review.rename.to}
                  </bdi>
                </dd>
              </div>
            </dl>
            <p className="muted">
              The file stays in place. Choose {action?.action === 'toggle' && action.enabled ? 'Disable' : 'Enable'} to
              reverse this rename.
            </p>
            <NativeDisclosure label="SHA-256 checksum">
              <code className="select-text text-xs">{review.rename.sha256}</code>
            </NativeDisclosure>
          </>
        ) : (
          <p className="text-sm">{review.change}</p>
        )}
      </div>
      <ImportedFiles review={review} />
      {review.before !== undefined && review.after !== undefined && (
        <>
          <div className="grid min-w-0 gap-2 lg:grid-cols-2">
            <Configuration title="Before" value={review.before} />
            <Configuration title="After" value={review.after} />
          </div>
          <p className="muted">
            {action?.action === 'restore'
              ? 'This restores the configuration only. Installed mod files stay in the folder.'
              : 'Launcher keeps the previous configuration for one restore.'}
          </p>
        </>
      )}
      <div className="grid min-w-0 gap-1">
        <h4 className="text-sm font-semibold">{review.orderable ? 'Resulting load order' : 'Enabled after changes'}</h4>
        {enabled.length ? (
          <ol className="max-h-48 list-decimal overflow-auto pl-6 text-sm">
            {enabled.map(({ name }) => (
              <li key={name}>
                <bdi>{name}</bdi>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">No mods enabled.</p>
        )}
      </div>
      <div className="actions">
        <Button disabled={pending} onClick={apply}>
          {pending ? 'Applying changes…' : 'Apply changes'}
        </Button>
        <Button variant="outline" disabled={pending} onClick={cancel}>
          Cancel
        </Button>
      </div>
    </section>
  );
}

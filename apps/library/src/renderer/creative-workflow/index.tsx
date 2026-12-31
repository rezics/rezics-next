import { OffsetPageNavigation } from '@rezics/ui/page-navigation';
import { Button } from '@rezics/ui/shadcn/button';
import { ToolbarButton } from '@rezics/ui/toolbar';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { Check, Copy, FileJson, FolderSearch, FolderTree, Search, Workflow as WorkflowIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  compareFolder,
  filename,
  type Inventory,
  readWorkflow,
  type Reference,
  requestedPaths,
  type RequestedPath,
  type Workflow,
} from './references';
import { workflowText } from './file';
import './workflow.css';

function* relativePaths(files: FileList) {
  for (const file of files) yield file.webkitRelativePath;
}

function CopyPaths({ paths }: { paths: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(paths);
      setState('copied');
    } catch {
      setState('manual');
    }
  }
  return (
    <>
      <Button variant="ghost" size="sm" className="ui-control-sm" type="button" onClick={copy}>
        {state === 'copied' ? <Check /> : <Copy />}
        <span aria-live="polite">{state === 'copied' ? 'Paths copied' : 'Copy paths to check'}</span>
      </Button>
      {state === 'manual' && (
        <label className="workflow-manual">
          Select and copy the paths manually
          <textarea readOnly value={paths} onFocus={(event) => event.currentTarget.select()} />
        </label>
      )}
    </>
  );
}

const pageSize = 20;

function ModelList({
  references,
  inventory,
  scope,
}: {
  scope: string | undefined;
  references: (Reference | RequestedPath)[];
  inventory: Inventory | undefined;
}) {
  const [start, setStart] = useState(0);
  const [query, search] = useState('');
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => setStart(0), [inventory]);
  // The filter and the visible page never change what Copy includes.
  const { rows, missing, paths } = useMemo(() => {
    const rows = references
      .map((ref) => ({ ref, match: inventory?.exact.get(ref.path) }))
      .sort((a, b) => Number(!!a.match) - Number(!!b.match));
    const unresolved = rows.filter((row) => !row.match);
    const paths = inventory && unresolved.map(({ ref }) => ref.path).join('\n');
    return { rows, missing: unresolved.length, paths };
  }, [references, inventory]);
  const filter = query.trim().toLowerCase();
  const visible = filter
    ? rows.filter(({ ref, match }) => ref.path.toLowerCase().includes(filter) || match?.toLowerCase().includes(filter))
    : rows;
  const total = rows.length;
  function page(offset: number) {
    setStart(offset);
    heading.current?.focus();
  }
  return (
    <>
      <div className="section-heading">
        <p role="status" ref={heading} tabIndex={-1}>
          {scope ? (
            <strong>
              <bdi>{scope}</bdi> ·{' '}
              {!inventory ? 'Referenced models' : missing ? missing + ' to check' : 'All listed paths found'}
            </strong>
          ) : inventory ? (
            <>
              <strong>
                {total - missing} of {total} found
              </strong>{' '}
              in <bdi>{inventory.name}</bdi>
            </>
          ) : (
            <strong>
              {total} model {total === 1 ? 'reference' : 'references'}
            </strong>
          )}
        </p>
        {paths && <CopyPaths key={paths} paths={paths} />}
      </div>
      {total > pageSize && (
        <div className="section-heading">
          <Input
            type="search"
            aria-label="Filter model paths"
            placeholder="Filter model paths"
            className="ui-control max-w-64"
            value={query}
            onChange={(event) => {
              search(event.target.value);
              setStart(0);
            }}
          />
          <p className="muted" role="status">
            {visible.length
              ? start + 1 + '–' + Math.min(start + pageSize, visible.length) + ' of ' + visible.length
              : 'No matching paths'}
            {paths && (filter ? ' · Copy ignores this filter' : ' · Copy includes all pages')}
          </p>
        </div>
      )}
      <ul>
        {visible.slice(start, start + pageSize).map(({ ref, match }) => {
          const { path } = ref;
          const alternatives = inventory?.byName.get(filename(path));
          const Icon = match ? Check : !inventory ? FileJson : alternatives ? FolderTree : Search;
          const local = match ?? path;
          const split = local.lastIndexOf('/') + 1;
          const issue = inventory && !match;
          return (
            <li key={path} data-result={issue ? 'check' : match ? 'found' : 'unchecked'}>
              <Icon aria-hidden="true" size={17} />
              <div>
                <div className="workflow-location">
                  <strong>
                    <bdi>{'requestedBy' in ref ? path : local.slice(split)}</bdi>
                  </strong>
                  {issue && <span>{alternatives ? 'Different location' : 'Not found here'}</span>}
                  {match && <span className="workflow-found">Found</span>}
                </div>
                {'requestedBy' in ref ? (
                  <p>
                    Requested by{' '}
                    {ref.requestedBy.map(({ file, source }, index) => (
                      <span key={index}>
                        {index > 0 && ', '}
                        <bdi>{file}</bdi>
                        {source === 'declared' && ' (declared)'}
                      </span>
                    ))}
                  </p>
                ) : (
                  <div className="workflow-path">
                    {issue && 'Expected in '}
                    <bdi>{local.slice(0, split)}</bdi>
                    {ref.source === 'declared' && ' · Declared in workflow'}
                  </div>
                )}
                {'requestedBy' in ref && match && match !== path && (
                  <p>
                    Found at <bdi>{match}</bdi>
                  </p>
                )}
                {issue &&
                  alternatives?.map((other) => (
                    <p key={other}>
                      Same name at <bdi>{other}</bdi>
                    </p>
                  ))}
                {issue && alternatives?.length === 3 && <p className="muted">Up to three locations shown.</p>}
              </div>
            </li>
          );
        })}
      </ul>
      <OffsetPageNavigation
        label="Resources"
        total={visible.length}
        offset={start}
        size={pageSize}
        onOffsetChange={page}
        showRange={false}
      />
    </>
  );
}

type Inspection = Workflow & { file: string; error?: string };

async function inspectFile(file: File): Promise<Inspection> {
  try {
    const content = await workflowText(file);
    return { file: file.name, ...readWorkflow(content) };
  } catch (reason) {
    return {
      file: file.name,
      references: [],
      incomplete: false,
      error: reason instanceof Error ? reason.message : 'Could not read this workflow.',
    };
  }
}

function Coverage({ items }: { items: Inspection[] }) {
  const partial = items.filter((item) => item.error || item.incomplete || !item.references.length);
  if (!partial.length) return null;
  return (
    <div role="status">
      <strong>Partial list. Review these files separately.</strong>
      {partial.map((item, index) => (
        <p key={index}>
          <bdi>{item.file}</bdi> ·{' '}
          {item.error ? 'Unreadable workflow' : item.incomplete ? 'Unresolved inputs' : 'No known models'}
        </p>
      ))}
    </div>
  );
}

function choiceSummary(item: Inspection, inventory: Inventory | undefined) {
  if (item.error) return 'Unreadable workflow';
  const count = item.references.length;
  if (!count) return 'No known models';
  if (!inventory) return count === 1 ? '1 reference' : count + ' references';
  return item.references.filter(({ path }) => inventory.exact.has(path)).length + ' of ' + count + ' found';
}

export function WorkflowInspector() {
  return (
    <Dialog>
      <DialogTrigger render={<ToolbarButton label="ComfyUI workflows" icon={<WorkflowIcon />} compact />} />
      <DialogContent className="library-dialog workflow-dialog">
        <InspectionPanel />
      </DialogContent>
    </Dialog>
  );
}

function InspectionPanel() {
  const workflow = useRef<HTMLInputElement>(null);
  const directory = useRef<HTMLInputElement>(null);
  const open = useRef<HTMLButtonElement>(null);
  const readId = useRef(0);
  useEffect(
    () => () => {
      // Stop reading the remaining files when the inspector closes.
      ++readId.current;
    },
    [],
  );
  const [items, setItems] = useState<Inspection[]>([]);
  const [chosen, choose] = useState<number | 'all'>(0);
  const [inventory, setInventory] = useState<Inventory>();
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  const paths = useMemo(() => requestedPaths(items), [items]);
  const result = chosen === 'all' ? undefined : items[chosen];
  const references = result?.references ?? paths;
  const hasFiles = items.length > 0;
  const many = items.length > 1;
  const canCompare = paths.length > 0;
  const scope = many ? (result?.file ?? 'All files') : undefined;

  function reset() {
    ++readId.current;
    setItems([]);
    choose(0);
    setInventory(undefined);
    setError('');
    setReading(false);
  }

  async function inspect(files: File[]) {
    if (files.length > 12) {
      setError('Choose up to 12 workflows together.' + (hasFiles ? ' The previous selection is still shown.' : ''));
      return;
    }
    reset();
    const id = readId.current;
    setReading(true);
    const next: Inspection[] = [];
    // Read sequentially to release each image buffer before opening the next.
    for (const file of files) {
      next.push(await inspectFile(file));
      if (id !== readId.current) return;
    }
    // Use the same selection positions in the chooser, coverage notes and path list.
    if (new Set(next.map((item) => item.file)).size < next.length) {
      for (const [index, item] of next.entries()) item.file = index + 1 + '. ' + item.file;
    }
    setItems(next);
    choose(
      Math.max(
        0,
        next.findIndex((item) => item.references.length > 0),
      ),
    );
    setReading(false);
  }

  function compare(files: FileList) {
    setError('');
    try {
      setInventory(compareFolder(paths, relativePaths(files)));
    } catch {
      setInventory(undefined);
      setError('No files to compare. Choose the models folder containing your model subfolders.');
    }
  }

  return (
    <div className="workflow-inspector">
      <div className="section-heading">
        <DialogTitle>ComfyUI workflows</DialogTitle>
        <div className="actions">
          <Button
            type="button"
            className="ui-control"
            ref={open}
            variant="outline"
            onClick={() => workflow.current?.click()}
          >
            <FileJson />
            {hasFiles ? 'Change files' : 'Choose files'}
          </Button>
          {(hasFiles || reading) && (
            <Button
              type="button"
              className="ui-control"
              variant="ghost"
              onClick={() => {
                reset();
                open.current?.focus();
              }}
            >
              {reading ? 'Cancel' : 'Clear'}
            </Button>
          )}
        </div>
      </div>
      <input
        hidden
        type="file"
        multiple
        ref={workflow}
        accept=".json,.png,application/json,image/png"
        aria-label="Workflow JSON or PNG"
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = '';
          if (files.length) void inspect(files);
        }}
      />
      {!hasFiles && (
        <p className="muted" role="status">
          {reading
            ? 'Reading workflows…'
            : 'Compare the models used by up to 12 ComfyUI JSON or PNG files. Files stay on this device.'}
        </p>
      )}
      {hasFiles && (!many || canCompare) && (
        <div className="workflow-compare">
          <div>
            {!many && result ? (
              <h3>
                <bdi>{result.file}</bdi>
              </h3>
            ) : (
              inventory && (
                <h3>
                  Compared with <bdi>{inventory.name}</bdi>
                </h3>
              )
            )}
            {canCompare && (
              <p className="muted">
                {inventory ? (
                  'Select the folder again after changing files.'
                ) : (
                  <>
                    Select your <strong>models</strong> folder to compare file paths on this device.
                  </>
                )}
              </p>
            )}
          </div>
          {canCompare && (
            <Button type="button" className="ui-control" onClick={() => directory.current?.click()}>
              <FolderSearch />
              {inventory ? 'Choose folder' : 'Compare folder'}
            </Button>
          )}
          <input
            hidden
            type="file"
            ref={directory}
            multiple
            webkitdirectory=""
            aria-label="Models folder"
            onChange={(event) => {
              const files = event.currentTarget.files;
              if (files) compare(files);
              event.currentTarget.value = '';
            }}
          />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {many && (
        <div className="workflow-choices" role="group" aria-label="Selected workflows">
          <Button variant="ghost" type="button" aria-pressed={chosen === 'all'} onClick={() => choose('all')}>
            <bdi>All files</bdi>
            <span>
              {paths.length} distinct {paths.length === 1 ? 'path' : 'paths'}
            </span>
          </Button>
          {items.map((item, i) => (
            <Button variant="ghost" type="button" key={i} aria-pressed={chosen === i} onClick={() => choose(i)}>
              <bdi>{item.file}</bdi>
              <span>{choiceSummary(item, inventory)}</span>
            </Button>
          ))}
        </div>
      )}
      {hasFiles && (
        <div className="workflow-details" key={chosen} aria-label={scope} role={many ? 'group' : undefined}>
          {chosen === 'all' && <Coverage items={items} />}
          {result?.incomplete && !!references.length && (
            <p role="status">Some loader inputs could not be resolved. Check their values in ComfyUI.</p>
          )}
          {result?.error ? (
            <p role="alert">{result.error}</p>
          ) : references.length ? (
            <ModelList scope={scope} references={references} inventory={inventory} />
          ) : (
            <p role="status">No model files identified. Check custom nodes and linked inputs in ComfyUI.</p>
          )}
          {!!references.length && (
            <p className="muted">Check custom nodes, extra model folders and compatibility in ComfyUI.</p>
          )}
        </div>
      )}
    </div>
  );
}

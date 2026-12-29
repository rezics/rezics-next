import type { Instance } from '@rezics/launcher-contract';
import { Button } from '@rezics/ui/shadcn/button';
import { ImagePlus, RotateCcw } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { Failure, useAction } from '../../actions';
import { LibraryArt } from './library-art';
import { bundledPluginManifests } from '@rezics/launcher-contract';
import type { LibraryGroup } from '../model/library-model';

const updates = new EventTarget();
const pendingReads = new Map<string, Promise<Blob | undefined>>();
function changed(id: string) {
  pendingReads.delete(id);
  updates.dispatchEvent(new Event(id));
}

function readCover(id: string) {
  const pending = pendingReads.get(id);
  if (pending) return pending;
  const read = artwork(id);
  pendingReads.set(id, read);
  const done = () => {
    if (pendingReads.get(id) === read) pendingReads.delete(id);
  };
  void read.then(done, done);
  return read;
}
let opened: Promise<IDBDatabase> | undefined;

async function covers() {
  if (!opened) {
    opened = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rezics.launcher.covers', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('artwork');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(new Error('Local cover storage is unavailable.'));
    });
  }
  try {
    return await opened;
  } catch (error) {
    opened = undefined;
    throw error;
  }
}

async function artwork(id: string, next?: Blob | null): Promise<Blob | undefined> {
  const db = await covers();
  return new Promise((resolve, reject) => {
    const operation = db.transaction('artwork', next === undefined ? 'readonly' : 'readwrite');
    const images = operation.objectStore('artwork');
    const result = next === undefined ? images.get(id) : next ? images.put(next, id) : images.delete(id);
    operation.oncomplete = () => {
      if (next !== undefined) changed(id);
      resolve(result.result instanceof Blob ? result.result : undefined);
    };
    operation.onabort = () => reject(new Error('Could not save this cover. Check available space.'));
  });
}

export async function saveImportedCover(id: string, image: Blob): Promise<boolean> {
  const db = await covers();
  return new Promise((resolve, reject) => {
    const operation = db.transaction('artwork', 'readwrite');
    const request = operation.objectStore('artwork').add(image, id);
    let inserted = true;
    request.onerror = (event) => {
      if (request.error?.name !== 'ConstraintError') return;
      event.preventDefault();
      inserted = false;
    };
    operation.oncomplete = () => {
      if (inserted) changed(id);
      resolve(inserted);
    };
    operation.onabort = () => reject(new Error('Could not save this cover. Check available space.'));
  });
}

async function chooseCover(id: string, file: File) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 12 * 1024 ** 2) {
    throw new Error('Choose a PNG, JPEG or WebP image up to 12 MB.');
  }
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('Choose a readable image.');
  });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 960 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare this cover.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
    if (!image) throw new Error('Could not prepare this cover.');
    await artwork(id, image);
  } finally {
    bitmap.close();
  }
}

function useCover(id: string) {
  const [value, setValue] = useState<{ id: string; image: Blob | undefined }>();
  useEffect(() => {
    if (typeof indexedDB === 'undefined') return;
    let version = 0;
    const read = () => {
      const current = ++version;
      void readCover(id).then(
        (image) => {
          if (current === version) setValue(image ? { id, image } : undefined);
        },
        () => {},
      );
    };
    read();
    updates.addEventListener(id, read);
    return () => {
      version++;
      updates.removeEventListener(id, read);
    };
  }, [id]);
  return value?.id === id ? value.image : undefined;
}

function LocalCover({ image, compact }: { image: Blob; compact: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const element = canvas.current!;
    let live = true;
    void createImageBitmap(image).then(
      (frame) => {
        if (live) {
          const ratio = compact ? Math.min(1, 80 / Math.max(frame.width, frame.height)) : 1;
          element.width = Math.max(1, Math.round(frame.width * ratio));
          element.height = Math.max(1, Math.round(frame.height * ratio));
          element.getContext('2d')?.drawImage(frame, 0, 0, element.width, element.height);
        }
        frame.close();
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [image, compact]);
  return <canvas ref={canvas} aria-hidden="true" className="local-cover" />;
}

export function CoverEditor({ id }: { id: string }) {
  const custom = useCover(id);
  const file = useRef<HTMLInputElement>(null);
  const action = useAction();
  return (
    <div className="grid gap-2">
      <div className="actions">
        <Button
          variant="outline"
          size="sm"
          type="button"
          disabled={action.pending}
          onClick={() => file.current?.click()}
        >
          <ImagePlus aria-hidden="true" />
          {custom ? 'Change cover' : 'Choose cover'}
        </Button>
        <input
          type="file"
          hidden
          ref={file}
          accept="image/jpeg,image/png,image/webp"
          aria-label="Local cover image"
          onChange={(event) => {
            const item = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (item) void action.run(() => chooseCover(id, item));
          }}
        />
        {custom && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={action.pending}
            onClick={() => void action.run(() => artwork(id, null))}
          >
            <RotateCcw />
            Reset cover
          </Button>
        )}
      </div>
      <Failure error={action.error} />
    </div>
  );
}

type GameArtProps = { game: Instance; compact?: boolean };

function PaintedGame({ game, compact = false }: GameArtProps) {
  const image = useCover(game.id);
  if (image) return <LocalCover image={image} compact={compact} />;
  return <LibraryArt seed={game.id + '|' + game.kind} kind={game.kind} compact={compact} />;
}

// Keep names and controls in the accessibility tree. Only nearby covers need a bitmap or SVG.
const artVisibility = new WeakMap<Element, (visible: boolean) => void>();
let artObserver: IntersectionObserver | undefined;

function NearbyArt(props: GameArtProps) {
  const marker = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = marker.current!;
    const observer = (artObserver ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) artVisibility.get(entry.target)?.(entry.isIntersecting);
      },
      { rootMargin: '500px' },
    ));
    artVisibility.set(element, setVisible);
    observer.observe(element);
    return () => {
      observer.unobserve(element);
      artVisibility.delete(element);
    };
  }, []);
  return (
    <span ref={marker} className="nearby-art" aria-hidden="true">
      {visible && <PaintedGame {...props} />}
    </span>
  );
}

export const GameArt = memo(function GameArt({ deferred, ...props }: GameArtProps & { deferred?: boolean }) {
  return deferred && typeof IntersectionObserver !== 'undefined' ? (
    <NearbyArt {...props} />
  ) : (
    <PaintedGame {...props} />
  );
});

export function CollectionArt({ group }: { group: LibraryGroup }) {
  const image = useCover(group.id);
  if (image) return <LocalCover image={image} compact={false} />;
  if (group.mode === 'provider' && !group.extension) {
    for (const manifest of Object.values(bundledPluginManifests)) {
      if ('collection' in manifest && manifest.collection.id === group.id)
        return <LibraryArt seed={group.id} kind={manifest.instanceKind} />;
    }
  }
  if (group.games.length === 1) return <GameArt game={group.games[0]!} />;
  if (group.games.length > 1)
    return (
      <span aria-hidden="true" className="collection-mosaic">
        {group.games.slice(0, 3).map((game) => (
          <span key={game.id}>
            <GameArt game={game} />
          </span>
        ))}
      </span>
    );
  return <LibraryArt seed={group.title} kind={group.mode === 'favorites' ? 'favorites' : 'collection'} />;
}

export function forgetCover(id: string) {
  void artwork(id, null).catch(() => {});
}

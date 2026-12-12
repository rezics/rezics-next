import { m } from '../paraglide/messages.js';
import { atlasListHref } from './address';
export function BadAtlasAddress() {
  return (
    <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
      <h1 className="text-xl font-medium">{m.atlas_core_invalid()}</h1>
      <a className="underline" href={atlasListHref()}>
        {m.atlas_gallery_title()}
      </a>
    </main>
  );
}

import { validateExtensionManifest, type ExtensionReview } from '@rezics/launcher-contract';
import type { searchMarketplace } from '@rezics/launcher-core';
import shelves from '../../../../examples/launcher/extensions/shelves/manifest.json';
import starlight from '../../../../examples/launcher/extensions/starlight/manifest.json';
import folders from '../../../../examples/launcher/extensions/starlight-folders/manifest.json';
import loader from '../../../../examples/launcher/extensions/starlight-loader/manifest.json';
import minecraft from '../../../../examples/launcher/extensions/minecraft-info/manifest.json';
import fieldKit from '../../../../examples/launcher/extensions/minecraft-workspace/manifest.json';
import checkpoints from '../../../../examples/launcher/extensions/novel-workspace/manifest.json';
import orchard from '../../../../examples/launcher/extensions/orchard/manifest.json';
import orchardLoader from '../../../../examples/launcher/extensions/orchard-loader/manifest.json';
import travelKit from '../../../../examples/launcher/extensions/starlight-workspace/manifest.json';

export const marketplaceExamples = [
  shelves,
  starlight,
  checkpoints,
  fieldKit,
  folders,
  loader,
  travelKit,
  minecraft,
  orchard,
  orchardLoader,
].map((manifest) => validateExtensionManifest(manifest));

export type MarketplacePage = Awaited<ReturnType<typeof searchMarketplace>>;
export type MarketplaceRepository = MarketplacePage['items'][number];

export interface MarketplaceApi {
  searchMarketplace(query: string, page: number): Promise<MarketplacePage>;
  previewMarketplaceExample(id: string): Promise<ExtensionReview>;
  copyMarketplaceLink(value: string): Promise<void>;
}

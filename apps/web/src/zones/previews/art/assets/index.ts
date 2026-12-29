import { graphicArt } from './graphics';
import { materialArt } from './materials';
import type { Motif } from '../../asset-fixtures/catalogue';
import lanterns from '../lanterns.webp?url';
import post from '../post.webp?url';
import { landscape } from './landscapes';
import { objectArt } from './objects';
import { fxArt, gestureArt, soundArt, spriteArt } from './motion';

export function featureArt(id: string) {
  return landscape(id === 'night-harbor' ? 'harbor' : id === 'glasshouse' ? 'garden' : 'pass', 1911, true);
}
export function assetArt(id: string, motif: Motif, seed: number) {
  if (id === 'starlit-trail') return lanterns;
  if (id === 'paper-ferry') return post;
  switch (motif) {
    case 'harbor':
    case 'garden':
    case 'pass':
      return landscape(motif, ['harbor-scene', 'palm-court', 'ridge-line'].includes(id) ? 1911 : seed);
    case 'sea':
    case 'rain':
    case 'bell':
    case 'score':
    case 'feet':
    case 'vocal':
      return soundArt(motif, seed, id === 'brass-chime');
    case 'ember':
    case 'snow':
    case 'rune':
    case 'storm':
    case 'aurora':
      return fxArt(motif, seed);
    case 'arc':
    case 'rig':
      return gestureArt(motif, seed);
    case 'moth':
    case 'fish':
    case 'bloom':
      return spriteArt(motif, seed, id === 'moon-moth');
    case 'wall':
    case 'marble':
    case 'tile':
    case 'wood':
    case 'fabric':
    case 'metal':
    case 'pearl':
    case 'water':
      return materialArt(motif, id === 'sea-wall' ? 1 : seed);
    case 'city':
    case 'mountain':
    case 'island':
    case 'print':
    case 'panel':
    case 'icons':
    case 'type':
    case 'sign':
      return graphicArt(motif, seed);
    default:
      return objectArt(motif, id === 'harbor-lantern' || id === 'fresnel-lens' ? 0 : id === 'quay-cottage' ? 1 : seed);
  }
}

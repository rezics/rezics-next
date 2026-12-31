import { imageOrigin } from '../../../../fixtures/storybook/images.ts';
import type { MediaSrc } from '../components/media-image-sources.ts';

// The two 30×45 encodings and synthetic credit examples use the same authored swatch.
export const swatchSrc: MediaSrc = ({ format }) => `${imageOrigin}/art/swatch.${format}`;

/** A deliberately corrupt image tests the decoder failure state without a network race. */
export const brokenSrc: MediaSrc = ({ format }) => `data:image/${format};base64,AAAA`;

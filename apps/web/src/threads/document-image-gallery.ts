import type { GalleryInspection } from '@rezics/ui/gallery';
import { createContext } from 'react';

export const DocumentImageGallery = createContext<GalleryInspection | undefined>(undefined);

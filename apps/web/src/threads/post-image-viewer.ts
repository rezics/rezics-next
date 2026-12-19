import { createContext, useContext } from 'react';
import type { DocumentImagePresentation } from './document-media';

export type PostImageItem = {
  trigger: HTMLButtonElement;
  image: DocumentImagePresentation;
  alt: string;
  title: string | undefined;
  onUnavailable: () => void;
};

export type PostImageViewer = {
  register(item: PostImageItem): () => void;
  open(trigger: HTMLButtonElement): void;
};

export const PostImageViewerContext = createContext<PostImageViewer | null>(null);

export function usePostImageViewer() {
  return useContext(PostImageViewerContext);
}

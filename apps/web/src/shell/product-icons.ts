import {
  ArrowDownWideNarrow,
  BookOpenCheck,
  FilePenLine,
  GitCompareArrows,
  ListOrdered,
  MapPinned,
  MessagesSquare,
  NotebookPen,
  Quote,
  type LucideIcon,
} from 'lucide-react';
import type { ProductId } from './product-navigation';

export const productIcons = {
  notes: NotebookPen,
  studio: FilePenLine,
  dialogue: MessagesSquare,
  worlds: MapPinned,
  lists: ListOrdered,
  compare: GitCompareArrows,
  cite: Quote,
  rank: ArrowDownWideNarrow,
  research: BookOpenCheck,
} satisfies Record<ProductId, LucideIcon>;

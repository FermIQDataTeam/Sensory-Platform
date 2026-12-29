import { createContext, useContext } from 'react';
import type { Product } from '../data/survey-domain';
import type { TaskPosition } from './serving-order';
import { useAuth } from '../contexts/auth-context';

export interface TastingPreview {
  product: Product;
  panelistId: string;
  serving?: TaskPosition;
  start: () => void;
  exit: () => void;
}
export const PreviewContext = createContext<TastingPreview | null>(null);
export function useTastingPreview() {
  const { user } = useAuth();
  const preview = useContext(PreviewContext);
  return user?.role === 'admin' ? preview : null;
}

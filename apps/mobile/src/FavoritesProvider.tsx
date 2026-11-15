import { createContext, useContext, type PropsWithChildren } from 'react';
import { useFavorites } from './use-favorites';

const FavoritesContext = createContext<ReturnType<typeof useFavorites> | null>(null);

export function FavoritesProvider({children}: PropsWithChildren) {
  const favorites = useFavorites();
  return <FavoritesContext.Provider value={favorites}>{children}</FavoritesContext.Provider>;
}

export function useSharedFavorites() {
  const favorites = useContext(FavoritesContext);
  if (!favorites) throw new Error('FavoritesProvider is required.');
  return favorites;
}

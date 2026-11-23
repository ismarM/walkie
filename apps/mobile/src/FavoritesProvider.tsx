import { createContext, useContext, type PropsWithChildren } from 'react';
import { useFavorites } from './use-favorites';

const FavoritesContext = createContext<ReturnType<typeof useFavorites> | null>(null);

export function FavoritesProvider({children, accountId}: PropsWithChildren<{accountId?: string}>) {
  const favorites = useFavorites(accountId);
  return <FavoritesContext.Provider value={favorites}>{children}</FavoritesContext.Provider>;
}

export function useSharedFavorites() {
  const favorites = useContext(FavoritesContext);
  if (!favorites) throw new Error('FavoritesProvider is required.');
  return favorites;
}

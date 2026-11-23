import { useCloudFavorites } from './saved/use-cloud-favorites';
import { createContext, useContext, type PropsWithChildren } from 'react';
import { useFavorites } from './use-favorites';

const FavoritesContext = createContext<ReturnType<typeof useFavorites> | null>(null);

export function FavoritesProvider({children, accountId}: PropsWithChildren<{accountId?: string}>) {
  if (accountId) return <CloudFavorites accountId={accountId}>{children}</CloudFavorites>;
  const favorites = useFavorites();
  return <FavoritesContext.Provider value={favorites}>{children}</FavoritesContext.Provider>;
}

export function useSharedFavorites() {
  const favorites = useContext(FavoritesContext);
  if (!favorites) throw new Error('FavoritesProvider is required.');
  return favorites;
}

function CloudFavorites({children, accountId}: PropsWithChildren<{accountId:string}>) {
 const favorites = useCloudFavorites(accountId);
 return <FavoritesContext.Provider value={favorites}>{children}</FavoritesContext.Provider>;
}

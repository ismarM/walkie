import { fetch } from 'expo/fetch';
import { Code, ConnectError } from '@connectrpc/connect';
import { createCatalogueClient } from './client';
export function remoteCatalogue() {
  return createCatalogueClient(process.env.EXPO_PUBLIC_API_URL ?? '', fetch);
}
export function catalogueError(error: unknown): string {
  const code = ConnectError.from(error).code;
  if (code === Code.NotFound) return 'Te poti ni v spletnem katalogu.';
  if (code === Code.InvalidArgument) return 'Preveri iskalni izraz ali izbrano pot.';
  if (code === Code.DeadlineExceeded) return 'Strežnik se ni odzval pravočasno. Poskusi znova.';
  return 'Spletnih podatkov ni mogoče pridobiti. Preveri povezavo in poskusi znova.';
}

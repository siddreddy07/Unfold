import { useSyncExternalStore } from 'react';
export function useStore(store: { subscribe(fn: () => void): () => void; version: number }) {
  return useSyncExternalStore(store.subscribe, () => store.version);
}

// Firebase exposes this at runtime in its React Native entry point, but omits it
// from the package's shared top-level declarations.
import 'firebase/auth';
declare module 'firebase/auth' {
  export function getReactNativePersistence(storage: {
    getItem(key: string): Promise<string | null>;
    setItem(key: string, value: string): Promise<void>;
    removeItem(key: string): Promise<void>;
  }): Persistence;
}

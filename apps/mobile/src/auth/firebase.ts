import { initializeApp, getApps } from 'firebase/app';
import { initializeAuth, getReactNativePersistence, type Auth } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
let instance: Auth | undefined;
export function firebaseAuth() {
  if (instance) return instance;
  const config = {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  };
  if (Object.values(config).some(value => !value)) throw new Error('auth/configuration');
  const app = getApps()[0] ?? initializeApp(config);
  instance = initializeAuth(app, {persistence: getReactNativePersistence(AsyncStorage)});
  instance.languageCode = 'sl';
  return instance;
}

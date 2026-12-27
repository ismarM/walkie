import type { ReactNode } from 'react';
import { emptyAnswers } from '@walkie/shared';
import { AuthLoading } from '../auth/AuthLoading';
import { useHikerProfile } from './HikerProfileProvider';
import { WalkingStyleScreen } from './WalkingStyleScreen';

/** F5P gate between sign-in and the app. "Kako hodiš?" shows only on a definitive "no record"; errors and slow networks never block the app. */
export function ProfileGate({children}: {children: ReactNode}) {
  const profile = useHikerProfile();
  if (profile.status === 'loading') return <AuthLoading />;
  if (profile.status === 'needs-onboarding') return <WalkingStyleScreen initial={emptyAnswers()} onSave={profile.save} />;
  return children;
}

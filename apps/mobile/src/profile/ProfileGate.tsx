import { useEffect, useState, type ReactNode } from 'react';
import { Modal } from 'react-native';
import { emptyAnswers } from '@walkie/shared';
import { AuthLoading } from '../auth/AuthScreens';
import { useHikerProfile } from './HikerProfileProvider';
import { OnboardingFlow } from './OnboardingFlow';

/**
 * F5P gate between sign-in and the app. Onboarding shows only on a definitive "no record" and stays
 * mounted until the user leaves its Done screen. Errors and slow networks never block the app.
 * Later edits (Home "Prilagodi predloge", Profile) open the same questions in a full-screen modal.
 */
export function ProfileGate({displayName, children}: {displayName?: string | null; children: ReactNode}) {
  const profile = useHikerProfile();
  const [firstRun, setFirstRun] = useState(false);
  useEffect(() => {if (profile.status === 'needs-onboarding') setFirstRun(true);}, [profile.status]);
  if (profile.status === 'loading') return <AuthLoading />;
  if (firstRun || profile.status === 'needs-onboarding') {
    return <OnboardingFlow mode={{kind: 'first-run'}} initial={emptyAnswers()} displayName={displayName}
      onSave={(answers, status) => profile.save(answers, status)} onClose={() => setFirstRun(false)} />;
  }
  const editor = profile.editor;
  return <>
    {children}
    <Modal visible={editor !== null} animationType="slide" presentationStyle="fullScreen" onRequestClose={profile.closeEditor}>
      {editor && <OnboardingFlow key={editor.mode === 'single' ? editor.step : 'all'} initial={profile.answers}
        mode={editor.mode === 'single' ? {kind: 'single', step: editor.step} : {kind: 'all'}}
        onSave={answers => editor.mode === 'single' ? profile.update(answers) : profile.save(answers, 'completed')}
        onClose={profile.closeEditor} />}
    </Modal>
  </>;
}

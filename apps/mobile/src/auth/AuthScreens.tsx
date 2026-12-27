import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Icon } from '../components/ui';
import { PrivacySheet } from '../profile/AboutSheets';
import { routePhoto } from '../route-photos';
import { authStrings as t, profileStrings } from '../strings';
import { colors, elevation, radii, spacing, typography } from '../theme';
import { useAuth } from './AuthProvider';
import { AuthFeedback, Field, PasswordField } from './fields';

type EmailMode = 'login' | 'register' | 'reset';

/** Everything before sign-in (UI7 §3). The e-mail address stays while moving between the screens; the password never does. */
export function AuthScreen() {
  const auth = useAuth();
  const [mode, setMode] = useState<EmailMode | null>(null);
  const [email, setEmail] = useState('');
  const go = (next: EmailMode | null) => { auth.clear(); setMode(next); };
  if (!mode) return <Welcome onEmail={() => go('login')} />;
  return <EmailScreen key={mode} mode={mode} email={email} onEmail={setEmail} onMode={go} onBack={() => go(mode === 'login' ? null : 'login')} />;
}

function Welcome({onEmail}: {onEmail: () => void}) {
  const auth = useAuth(), insets = useSafeAreaInsets();
  const [privacy, setPrivacy] = useState(false);
  return <View testID="welcome" style={styles.welcome}>
    <View style={styles.photo} accessible={false} importantForAccessibility="no-hide-descendants">
      <Image source={routePhoto('lovrenska-jezera')} resizeMode="cover" style={styles.fill} />
      <Image source={require('../../assets/welcome-shade.png')} resizeMode="stretch" style={styles.fill} />
    </View>
    <ScrollView contentContainerStyle={[styles.welcomeContent, {paddingTop: insets.top + spacing.xxl, paddingBottom: Math.max(insets.bottom, spacing.lg), paddingLeft: Math.max(insets.left, spacing.lg), paddingRight: Math.max(insets.right, spacing.lg)}]}>
      <View style={styles.brand}><Icon name="terrain" size={40} color={colors.onForest} /><Text accessibilityRole="header" style={styles.wordmark}>Walkie</Text></View>
      <View style={styles.actions}>
        <Text style={styles.tagline}>{t.tagline}</Text>
        <AuthFeedback />
        {/* Google's rules: its own coloured logo on white, without changes. */}
        <Pressable accessibilityRole="button" accessibilityLabel={t.google} accessibilityState={{disabled: auth.busy, busy: auth.busy}} disabled={auth.busy} onPress={() => void auth.google()}
          style={({pressed}) => [styles.button, styles.google, pressed && styles.pressed]}>
          {auth.busy ? <ActivityIndicator size="small" color={colors.primary} /> : <Image source={require('../../assets/google-g.png')} accessible={false} style={styles.googleLogo} />}
          <Text style={styles.googleText}>{t.google}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t.email} accessibilityState={{disabled: auth.busy}} disabled={auth.busy} onPress={onEmail}
          style={({pressed}) => [styles.button, styles.email, (pressed || auth.busy) && styles.pressed]}>
          <Icon name="email-outline" size={22} color={colors.onForest} /><Text style={styles.emailText}>{t.email}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={profileStrings.privacy} onPress={() => setPrivacy(true)} style={({pressed}) => [styles.privacy, pressed && styles.pressed]}>
          <Text style={styles.privacyText}>{profileStrings.privacy}</Text></Pressable>
      </View>
    </ScrollView>
    {privacy && <PrivacySheet onClose={() => setPrivacy(false)} />}
  </View>;
}

function EmailScreen({mode, email, onEmail, onMode, onBack}: {mode: EmailMode; email: string; onEmail: (value: string) => void; onMode: (mode: EmailMode) => void; onBack: () => void}) {
  const auth = useAuth(), insets = useSafeAreaInsets();
  const [name, setName] = useState(''), [password, setPassword] = useState('');
  const passwordField = useRef<TextInputInstance>(null);
  const back = useRef(onBack); back.current = () => { if (!auth.busy) onBack(); };
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => { back.current(); return true; });
    return () => handler.remove();
  }, []);
  function submit() { if (mode === 'reset') void auth.reset(email); else void auth.email(email, password, mode === 'register', name); }
  return <KeyboardAvoidingView testID={`auth-${mode}`} behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.screen}>
    <StatusBar barStyle="dark-content" />
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.form, {paddingTop: insets.top + spacing.sm, paddingBottom: Math.max(insets.bottom, spacing.lg), paddingLeft: Math.max(insets.left, spacing.lg), paddingRight: Math.max(insets.right, spacing.lg)}]}>
      <Pressable accessibilityRole="button" accessibilityLabel={t.back} accessibilityState={{disabled: auth.busy}} disabled={auth.busy} onPress={onBack} style={({pressed}) => [styles.back, elevation.card, pressed && styles.pressed]}>
        <Icon name="chevron-left" size={28} /></Pressable>
      <Text accessibilityRole="header" style={[typography.display, styles.title]}>{t.titles[mode]}</Text>
      {mode === 'reset' && <Text style={typography.body}>{t.resetLead}</Text>}
      {mode === 'register' && <Field label={t.name} value={name} onChangeText={setName} maxLength={80} autoComplete="name" editable={!auth.busy} />}
      <Field label={t.address} value={email} onChangeText={onEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" editable={!auth.busy}
        returnKeyType={mode === 'reset' ? 'send' : 'next'} submitBehavior={mode === 'reset' ? 'blurAndSubmit' : 'submit'} onSubmitEditing={() => { if (mode === 'reset') submit(); else passwordField.current?.focus(); }} />
      {mode !== 'reset' && <PasswordField ref={passwordField} hint={mode === 'register' ? t.newPassword : undefined} value={password} onChangeText={setPassword} editable={!auth.busy}
        autoComplete={mode === 'register' ? 'new-password' : 'current-password'} returnKeyType="go" onSubmitEditing={submit} />}
      {mode === 'login' && <Pressable accessibilityRole="button" accessibilityLabel={t.forgot} disabled={auth.busy} onPress={() => onMode('reset')} style={({pressed}) => [styles.forgot, pressed && styles.pressed]}>
        <Text style={styles.forgotText}>{t.forgot}</Text></Pressable>}
      <AuthFeedback />
      <Button title={t.submit[mode]} busy={auth.busy} onPress={submit} />
      {mode === 'login' && <Button title={t.titles.register} variant="secondary" disabled={auth.busy} onPress={() => onMode('register')} />}
    </ScrollView>
  </KeyboardAvoidingView>;
}
const styles = StyleSheet.create({
  welcome: {flex: 1, backgroundColor: colors.forest}, photo: {position: 'absolute', top: 0, left: 0, right: 0, height: '74%'}, fill: {position: 'absolute', top: 0, left: 0, width: '100%', height: '100%'},
  welcomeContent: {flexGrow: 1, justifyContent: 'space-between', gap: spacing.xxl},
  brand: {flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: spacing.sm}, wordmark: {fontSize: 34, lineHeight: 42, fontWeight: '800', letterSpacing: -1, color: colors.onForest},
  actions: {gap: spacing.md}, tagline: {fontSize: 30, lineHeight: 37, fontWeight: '800', letterSpacing: -0.8, color: colors.onForest, textAlign: 'center', marginBottom: spacing.md},
  button: {minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: 16},
  google: {backgroundColor: '#ffffff'}, googleLogo: {width: 20, height: 20}, googleText: {fontSize: 16, lineHeight: 22, fontWeight: '700', color: '#1f1f1f', flexShrink: 1},
  email: {backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassLine}, emailText: {fontSize: 16, lineHeight: 22, fontWeight: '700', color: colors.onForest, flexShrink: 1},
  privacy: {minHeight: 48, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg}, privacyText: {...typography.body, color: colors.onForestMuted}, pressed: {opacity: 0.7},
  screen: {flex: 1, backgroundColor: colors.canvas}, form: {flexGrow: 1, gap: spacing.md}, title: {marginTop: spacing.sm, marginBottom: spacing.xs},
  back: {width: 48, height: 48, borderRadius: radii.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface},
  forgot: {minHeight: 48, alignSelf: 'flex-end', justifyContent: 'center'}, forgotText: {...typography.body, fontWeight: '600', color: colors.primary},
});

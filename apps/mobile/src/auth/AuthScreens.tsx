import { useState, type PropsWithChildren } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from '../theme';
import { useAuth } from './AuthProvider';
import { HikerProfileCard } from '../profile/HikerProfileCard';
import { useOptionalHikerProfile } from '../profile/HikerProfileProvider';

function Frame({children}: PropsWithChildren) {
  return <SafeAreaView style={styles.root}><KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>{children}</ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;
}
function Button({title, onPress, disabled = false, secondary = false}: {title:string; onPress:()=>void; disabled?:boolean; secondary?:boolean}) {
  return <Pressable accessibilityRole="button" accessibilityState={{disabled}} disabled={disabled} onPress={onPress}
    style={[styles.button, secondary && styles.secondary, disabled && {opacity:0.5}]}><Text style={[styles.buttonText, secondary && {color:colors.forest}]}>{title}</Text></Pressable>;
}
function Feedback() {
  const auth = useAuth();
  return <>{auth.busy && <ActivityIndicator accessibilityLabel="Prosimo, počakaj" color={colors.primary} />}
    {auth.error && <Text accessibilityRole="alert" style={styles.error}>{auth.error}</Text>}
    {auth.notice && <Text accessibilityLiveRegion="polite" style={styles.body}>{auth.notice}</Text>}</>;
}
export function AuthScreen() {
  const auth = useAuth();
  const [mode, setMode] = useState<'login'|'register'|'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  function change(next: typeof mode) {setPassword(''); setMode(next);}
  return <Frame>
    <View style={styles.hero}><Text style={styles.brand}>WALKIE / SLOVENIJA</Text><Text style={styles.title}>Tvoja naslednja pot<Text> </Text>se začne tukaj.</Text>
      <Text style={styles.intro}>Prijavi se in odkrivaj Slovenijo v svojem ritmu.</Text></View>
    <View style={styles.card}><Text style={styles.heading}>{mode === 'login' ? 'Dobrodošel nazaj' : mode === 'register' ? 'Ustvari svoj račun' : 'Pozabljeno geslo'}</Text>
      {mode !== 'reset' && <><Button title="Nadaljuj z Googlom" secondary disabled={auth.busy} onPress={() => void auth.google()} /><Text style={styles.separator}>ali z e-pošto</Text></>}
      {mode === 'register' && <TextInput accessibilityLabel="Ime" placeholder="Tvoje ime" value={name} onChangeText={setName} maxLength={80} style={styles.input} autoComplete="name" editable={!auth.busy} />}
      <TextInput accessibilityLabel="E-pošta" placeholder="E-pošta" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" style={styles.input} editable={!auth.busy} />
      {mode !== 'reset' && <TextInput accessibilityLabel="Geslo" placeholder={mode === 'register' ? 'Geslo (vsaj 8 znakov)' : 'Geslo'} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} style={styles.input} editable={!auth.busy} />}
      <Feedback />
      <Button title={mode === 'login' ? 'Prijavi se' : mode === 'register' ? 'Ustvari račun' : 'Pošlji povezavo'} disabled={auth.busy}
        onPress={() => {if (mode === 'reset') void auth.reset(email); else void auth.email(email, password, mode === 'register', name);}} />
      {mode === 'login' && <Button title="Pozabljeno geslo?" secondary disabled={auth.busy} onPress={() => change('reset')} />}
      <Button title={mode === 'login' ? 'Nov na Walkie? Ustvari račun' : 'Že imaš račun? Prijavi se'} secondary disabled={auth.busy} onPress={() => change(mode === 'login' ? 'register' : 'login')} />
    </View><Text style={styles.footer}>Manj iskanja. Več narave.</Text>
  </Frame>;
}
export function ProfileScreen({onSavedPlans}: {onSavedPlans?:()=>void}) {
  const auth = useAuth();
  const hiker = useOptionalHikerProfile();
  const [name, setName] = useState(auth.user?.displayName ?? '');
  const shown = auth.user?.displayName || 'Pohodnik';
  const initials = shown.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toLocaleUpperCase('sl-SI') ?? '').join('');
  return <Frame>
    <View style={styles.profileHero}>
      {auth.user?.photoURL ? <Image source={{uri:auth.user.photoURL}} accessibilityLabel="Profilna fotografija" style={styles.avatar} />
        : <View style={[styles.avatar, styles.initials]} accessible={false}><Text style={styles.initialsText}>{initials}</Text></View>}
      <View style={{flex:1, gap:2}}>
        <Text accessibilityRole="header" style={styles.profileName}>{shown}</Text>
        <Text selectable style={styles.profileMeta}>{auth.user?.email}</Text>
        <Text style={styles.profileMeta}>Prijava: {auth.user?.providerData.map(p => p.providerId === 'google.com' ? 'Google' : 'E-pošta in geslo').join(', ')}</Text>
      </View>
    </View>
    {hiker && <HikerProfileCard />}
    <View style={styles.card}>
      <Text style={styles.subheading}>Moje poti</Text>
      <Text style={styles.body}>Načrti in priljubljene poti se sinhronizirajo s tvojim računom.</Text>
      <Button title="Moje poti" onPress={() => onSavedPlans?.()} />
    </View>
    <View style={styles.card}>
      <Text style={styles.subheading}>Račun</Text>
      <Text style={styles.body}>Prikazno ime</Text><TextInput accessibilityLabel="Prikazno ime" value={name} onChangeText={setName} maxLength={80} style={styles.input} editable={!auth.busy} />
      <Button title="Shrani ime" disabled={auth.busy} onPress={() => void auth.saveName(name)} /><Feedback />
      {auth.user?.providerData.some(p => p.providerId === 'password') && <Button title="Ponastavi geslo" secondary disabled={auth.busy} onPress={() => void auth.reset(auth.user?.email ?? '')} />}
      <Button title="Odjavi se" secondary disabled={auth.busy} onPress={() => void auth.logout()} />
    </View>
  </Frame>;
}
export function AuthLoading() {
  return <SafeAreaView style={[styles.root, {justifyContent:'center',alignItems:'center'}]}><Text style={styles.heading}>Walkie</Text><ActivityIndicator color={colors.primary} /><Text style={styles.body}>Pripravljamo tvojo pot …</Text></SafeAreaView>;
}
const styles = StyleSheet.create({
  root:{flex:1,backgroundColor:colors.canvas},content:{flexGrow:1,padding:24,gap:24},
  hero:{backgroundColor:colors.forest,borderRadius:28,padding:24,gap:18},
  brand:{color:colors.onForestMuted,fontSize:12,fontWeight:'800',letterSpacing:2},
  title:{color:colors.onForest,fontSize:32,lineHeight:39,fontWeight:'800'},
  intro:{color:colors.onForestMuted,fontSize:16,lineHeight:24},
  card:{backgroundColor:colors.surface,borderRadius:24,padding:20,gap:14},
  heading:{color:colors.forest,fontSize:25,fontWeight:'800'},body:{color:colors.text,fontSize:15,lineHeight:23},
  input:{minHeight:52,borderWidth:1,borderColor:colors.divider,borderRadius:14,padding:14,fontSize:16,color:colors.text,backgroundColor:colors.canvas},
  button:{minHeight:50,justifyContent:'center',alignItems:'center',padding:12,borderRadius:14,backgroundColor:colors.forest},
  secondary:{backgroundColor:colors.soft},buttonText:{color:colors.onForest,fontSize:15,fontWeight:'700',textAlign:'center'},
  separator:{textAlign:'center',color:colors.muted},error:{color:colors.error,fontSize:15,lineHeight:22},
  footer:{color:colors.muted,textAlign:'center',fontSize:13},
  profileHero:{flexDirection:'row',alignItems:'center',gap:16,backgroundColor:colors.forest,borderRadius:28,padding:20},
  avatar:{width:72,height:72,borderRadius:36},initials:{backgroundColor:colors.leaf,alignItems:'center',justifyContent:'center'},
  initialsText:{color:colors.onForest,fontSize:26,fontWeight:'800'},
  profileName:{color:colors.onForest,fontSize:24,lineHeight:29,fontWeight:'800',letterSpacing:-0.5},
  profileMeta:{color:colors.onForestMuted,fontSize:14,lineHeight:20},
  subheading:{color:colors.forest,fontSize:18,fontWeight:'800'},
});

import { useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { HomeRoute } from '@walkie/shared';
import { HomeRouteCard } from '../components/HomeRouteCard';
import { Button, Disclosure, ForestHeader, InlineStatus } from '../components/ui';
import { useSharedFavorites } from '../FavoritesProvider';
import { colors, typography } from '../theme';
import { remoteCatalogue } from './remote';
import { useRemoteRequest } from './use-remote-request';

export function CatalogueScreen({active, onBack, onSelect}: {
  active: boolean; onBack: () => void; onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [streaming, setStreaming] = useState(false);
  const request = useRemoteRequest<readonly HomeRoute[]>([], active);
  const last = useRef<'list' | 'search' | 'stream'>('list');
  const favorites = useSharedFavorites();
  const insets = useSafeAreaInsets();
  const invalid = [...query.trim()].length > 200;
  function run(kind: 'list' | 'search' | 'stream') {
    if (kind !== 'list' && invalid) return;
    last.current = kind; setStreaming(kind === 'stream');
    const text = query.trim();
    void request.run(`${kind}:${kind === 'list' ? '' : text}`, async (signal, emit) => {
      const client = remoteCatalogue();
      if (kind === 'list') emit(await client.list(signal));
      else if (kind === 'search') emit(await client.search(text, signal));
      else {
        const rows: HomeRoute[] = [];
        for await (const route of client.stream(text, signal)) {rows.push(route); emit([...rows]);}
      }
    });
  }
  const pending = request.status === 'loading';
  return <ScrollView testID="remote-catalogue" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
    contentContainerStyle={{flexGrow:1, backgroundColor:colors.canvas, paddingBottom:Math.max(24,insets.bottom)}}>
    <ForestHeader style={{padding:20, gap:8}}><Text style={[typography.title,{color:colors.onForest}]}>Poti s spleta</Text></ForestHeader>
    <View style={{padding:16, gap:12}}>
      <Button title="Nazaj na shranjene poti" variant="ghost" onPress={() => {request.cancel(); onBack();}} />
      <Text style={typography.body}>Pridobi objavljene podatke s strežnika. Shranjene poti ostanejo na voljo brez povezave.</Text>
      <Button title="Naloži poti" variant="secondary" onPress={() => run('list')} />
      <TextInput accessibilityLabel="Išči poti na spletu" placeholder="Ime poti ali območje" value={query}
        onChangeText={value => {setQuery(value); request.reset();}} autoCorrect={false} autoCapitalize="none"
        returnKeyType="search" onSubmitEditing={() => run('search')}
        style={{...typography.body, backgroundColor:colors.surface, borderRadius:16, padding:14, minHeight:48}} />
      {invalid && <InlineStatus kind="error" message="Iskalni izraz naj ima največ 200 znakov." />}
      <View style={{flexDirection:'row', flexWrap:'wrap', gap:8}}>
        <Button title="Išči" disabled={invalid} onPress={() => run('search')} />
        <Button title="Prikazuj sproti" variant="secondary" disabled={invalid} onPress={() => run('stream')} />
      </View>
      {pending && <><InlineStatus kind="loading" message={streaming ? 'Prejemam poti sproti…' : 'Nalagam poti…'} />
        <Button title="Prekliči nalaganje" variant="ghost" onPress={request.cancel} /></>}
      {request.status === 'idle' && <Text style={typography.caption}>Za prikaz izberi nalaganje ali iskanje. Sprememba izraza še ne pošlje iskanja.</Text>}
      {request.status === 'cancelled' && <InlineStatus message="Nalaganje je preklicano. Prejete poti so lahko nepopolne." />}
      {request.error && <InlineStatus kind="error" message={`${request.error} Prejete poti so lahko nepopolne.`} />}
      {(request.status === 'error' || request.status === 'cancelled') && <Button title="Poskusi znova" onPress={() => run(last.current)} />}
      {request.status === 'success' && <Text accessibilityLiveRegion="polite" style={typography.body}>
        {request.value.length ? 'Nalaganje je končano.' : 'Ni zadetkov. Poskusi drug iskalni izraz.'}</Text>}
      <Text accessibilityLiveRegion="polite" style={typography.caption}>{request.value.length} prejetih poti</Text>
      <View style={{flexDirection:'row', flexWrap:'wrap', gap:10}}>{request.value.map(route =>
        <HomeRouteCard key={route.id} route={route} favorite={favorites.ids.includes(route.id)}
          favoritesBusy={!favorites.ready || favorites.busy} onToggleFavorite={favorites.toggle}
          onSelect={route => {request.cancel(); onSelect(route.id);}} />)}</View>
      {request.value.length > 0 && <Disclosure title="Viri in fotografije">
        {request.value.map(route => <View key={route.id} style={{gap:4}}>
          <Text style={typography.heading}>{route.name}</Text>
          <Text selectable style={typography.caption}>Podatki: {route.source.name} · {route.source.checked}
{route.source.url}</Text>
          <Text selectable style={typography.caption}>Foto: {route.photo.title} · {route.photo.author} · {route.photo.license}
{route.photo.url}
{route.photo.licenseUrl}</Text>
        </View>)}
      </Disclosure>}
      {favorites.error && <><InlineStatus kind="error" message={favorites.error} />
        <Button title="Poskusi znova s priljubljenimi" busy={favorites.busy} onPress={favorites.retry} /></>}
    </View>
  </ScrollView>;
}

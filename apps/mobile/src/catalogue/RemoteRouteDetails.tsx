import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { RouteDetailsScreen } from '../screens/RouteDetailsScreen';
import type { AssociatedRoutePlan, PublishedRouteDetails } from '../route-details';
import { Button, InlineStatus } from '../components/ui';
import { remoteCatalogue } from './remote';
import { useRemoteRequest } from './use-remote-request';

export function RemoteRouteDetails(props: {active?: boolean; routeId: string; associated: AssociatedRoutePlan | null;
  onBack: () => void; onOpenPlanner: () => void; onPrepare: () => void; onView3D: () => void;}) {
  const request = useRemoteRequest<PublishedRouteDetails | null>(null);
  const [bundled, setBundled] = useState<string | null>(null);
  function load() {
    void request.run(props.routeId, async (signal, emit) => emit(await remoteCatalogue().details(props.routeId, signal)));
  }
  // Mount follows explicit online-card selection. Ordinary bundled Details never fetches.
  useEffect(() => {load();}, [props.routeId]);
  if (bundled === props.routeId) return <View style={{flex:1}}><InlineStatus message="Prikazan je shranjeni opis poti." />
    <RouteDetailsScreen {...props} /></View>;
  if (request.value && request.value.route.id === props.routeId) return <RouteDetailsScreen {...props} details={request.value} />;
  return <View style={{padding:20, gap:12}}>
    <InlineStatus kind={request.error ? 'error' : request.status === 'loading' ? 'loading' : 'info'}
      message={request.error ?? (request.status === 'cancelled' ? 'Nalaganje opisa je preklicano.' : 'Nalagam opis poti…')} />
    {(request.status === 'error' || request.status === 'cancelled') && <Button title="Poskusi znova" onPress={load} />}
    {request.status === 'loading' && <Button title="Prekliči nalaganje" variant="ghost" onPress={request.cancel} />}
    <Button title="Odpri shranjeni opis" variant="secondary" onPress={() => {request.cancel(); setBundled(props.routeId);}} />
    <Button title="Nazaj na prejšnji zaslon" variant="ghost" onPress={() => {request.cancel(); props.onBack();}} />
  </View>;
}

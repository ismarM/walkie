import { type ReactNode, useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';
import { createNavigatorFactory, useNavigationBuilder } from '@react-navigation/native';
import { StackRouter } from '@react-navigation/routers';
import { destinationAction, readDestination, type Destination } from './navigation';
import { myRoutesStrings } from './strings';

type Controls = {
  route: Destination;
  open: (destination: Destination) => void;
  back: () => void;
};
type Props = {children: ReactNode; renderSessions: (controls: Controls) => ReactNode};

const myRoutesAnnouncement = (destination: Destination) => destination.name === 'savedPlans' && destination.params
  ? `${myRoutesStrings.title}, ${myRoutesStrings.tabs[destination.params.tab]}` : myRoutesStrings.title;

// React Navigation owns history and Back. The retained session host owns mounting;
// popping a route must not dispose a pending preparation or the native Planner map.
function RetainedStack({children, renderSessions}: Props) {
  const {state, navigation, render} = useNavigationBuilder(StackRouter, {children, initialRouteName: 'home'});
  const route = state.routes[state.index];
  const destination = readDestination(route);
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(route.name === 'profile' ? 'Profil' : route.name === 'home' ? 'Domov'
      : route.name === 'catalogue' ? 'Poti s spleta' : route.name === 'discover' ? 'Raziskuj' : route.name === 'planner' ? 'Načrt poti' : route.name === 'createRoute' ? 'Ustvari svojo pot' : route.name === 'routeDetails' ? 'Podrobnosti poti' : route.name === 'trailPlan' ? 'Načrt pohoda'
      : route.name === 'hike' ? 'Pohod' : route.name === 'savedPlans' ? myRoutesAnnouncement(destination) : route.name === 'navigationPreview' ? '3D predogled navigacije' : 'Priprava na pohod');
  }, [route.key, route.params]);
  return render(renderSessions({route: destination,
    open: destination => navigation.dispatch(destinationAction(destination)),
    back: () => navigation.goBack(),
  }));
}
const Stack = createNavigatorFactory(RetainedStack)();
const RouteRegistration = () => null;

export function WalkieNavigator({children}: {children: Props['renderSessions']}) {
  return <Stack.Navigator renderSessions={children}>
    <Stack.Screen name="savedPlans" component={RouteRegistration} />
    <Stack.Screen name="hike" component={RouteRegistration} />
    <Stack.Screen name="profile" component={RouteRegistration} />
    <Stack.Screen name="home" component={RouteRegistration} />
    <Stack.Screen name="catalogue" component={RouteRegistration} />
    <Stack.Screen name="discover" component={RouteRegistration} />
    <Stack.Screen name="routeDetails" component={RouteRegistration} />
    <Stack.Screen name="trailPlan" component={RouteRegistration} />
    <Stack.Screen name="planner" component={RouteRegistration} />
    <Stack.Screen name="createRoute" component={RouteRegistration} />
    <Stack.Screen name="preparation" component={RouteRegistration} />
    <Stack.Screen name="navigationPreview" component={RouteRegistration} />
  </Stack.Navigator>;
}

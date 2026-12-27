import React from 'react';
import { View } from 'react-native';
import { jest } from '@jest/globals';

/** The native map boundary: a map that is laid out and ready right after it mounts, unless a test turns that off. */
export const nativeMap = {fit: jest.fn(), animateToRegion: jest.fn(), animateCamera: jest.fn(), automatic: true};
type Props = {testID?: string; onMapReady?: () => void; onLayout?: (event: unknown) => void};
const MapView = React.forwardRef((props: Props, ref: React.Ref<unknown>) => {
  React.useImperativeHandle(ref, () => ({fitToCoordinates: nativeMap.fit, animateToRegion: nativeMap.animateToRegion, animateCamera: nativeMap.animateCamera}));
  React.useEffect(() => {
    if (!nativeMap.automatic) return;
    props.onLayout?.({nativeEvent: {layout: {width: 390, height: 420}}}); props.onMapReady?.();
  }, []);
  return React.createElement(View, {...props, testID: 'native-map'} as object);
});
const child = (testID: string) => (props: Props) => React.createElement(View, {...props, testID: props.testID ?? testID} as object);
export const nativeMapModule = {__esModule: true, default: MapView, Marker: child('marker'), Polyline: child('route-line')};

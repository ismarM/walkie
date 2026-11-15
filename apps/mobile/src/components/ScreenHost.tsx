import type { PropsWithChildren } from 'react';
import { View } from 'react-native';

export function ScreenHost({active, testID, children}: PropsWithChildren<{active: boolean; testID: string}>) {
  return <View testID={testID} style={{flex: 1, display: active ? 'flex' : 'none'}}
    pointerEvents={active ? 'auto' : 'none'} accessibilityElementsHidden={!active}
    importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}>
    {children}
  </View>;
}

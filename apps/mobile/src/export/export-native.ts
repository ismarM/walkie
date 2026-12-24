import type { ComponentType } from 'react';
import { Platform, TurboModuleRegistry, type StyleProp, type ViewStyle } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

// The only place that touches the native parts of the PDF export. A build made before UI3 does not contain them, and importing
// the packages there would stop the app, so they are loaded only after this check (docs/product/UI3_IZVOZ_PDF.md §7).
export function exportAvailable(): boolean {
  return requireOptionalNativeModule('ExpoPrint') !== null && requireOptionalNativeModule('ExpoSharing') !== null && TurboModuleRegistry.get('RNCWebViewModule') !== null;
}
export type PreviewProps = {source: {html: string}; originWhitelist: string[]; javaScriptEnabled: boolean; style?: StyleProp<ViewStyle>; testID?: string; accessibilityLabel?: string;
  setSupportMultipleWindows?: boolean; onShouldStartLoadWithRequest?: (request: {url: string}) => boolean; scalesPageToFit?: boolean; setBuiltInZoomControls?: boolean; setDisplayZoomControls?: boolean; nestedScrollEnabled?: boolean};
export const previewComponent = (): ComponentType<PreviewProps> => (require('react-native-webview') as {WebView: ComponentType<PreviewProps>}).WebView;

const A4 = {width: 595, height: 842}; // points
/** Makes the PDF, opens the share menu and leaves no copy behind. Returns false when the device cannot share files. */
export async function sharePdf(html: string, fileName: string): Promise<boolean> {
  const print = require('expo-print') as typeof import('expo-print'), sharing = require('expo-sharing') as typeof import('expo-sharing');
  const {Directory, File, Paths} = require('expo-file-system') as typeof import('expo-file-system');
  if (!await sharing.isAvailableAsync()) return false;
  const folder = new Directory(Paths.cache, 'walkie-export');
  if (folder.exists) folder.delete();
  folder.create({intermediates: true});
  const {uri} = await print.printToFileAsync({html, ...A4, margins: {top: 0, right: 0, bottom: 0, left: 0}});
  const file = new File(folder, fileName);
  try {
    await new File(uri).move(file);
    await sharing.shareAsync(file.uri, {mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: fileName});
  } finally {
    // On Android the receiving app may still be reading; that copy is removed by the next export or by the system.
    if (Platform.OS === 'ios' && folder.exists) folder.delete();
  }
  return true;
}

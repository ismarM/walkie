module.exports = ({config: base}) => ({
  ...base,
  scheme: 'walkie',
  ios: {...base.ios, bundleIdentifier: 'si.walkie.app'},
  android: {package: 'si.walkie.app'},
  plugins: [
    ...base.plugins,
    'expo-dev-client',
    ...(process.env.GOOGLE_IOS_URL_SCHEME ? [['@react-native-google-signin/google-signin', {iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME}]] : []),
  ],
});

import type { ExpoConfig } from 'expo/config';

const bundleIdentifier = process.env.IOS_BUNDLE_ID || 'com.pocketfx.app';
const config: ExpoConfig = {
  name: 'PocketFX',
  slug: 'pocketfx',
  version: '1.0.0',
  scheme: 'pocketfx',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  platforms: ['ios', 'web'],
  ios: {
    bundleIdentifier,
    supportsTablet: false,
    usesAppleSignIn: true,
    entitlements: { 'com.apple.security.application-groups': [`group.${bundleIdentifier}`] },
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      PocketFXAppGroup: `group.${bundleIdentifier}`,
      PocketFXProProduct: process.env.IOS_PRO_PRODUCT_ID || `${bundleIdentifier}.pro`,
    },
  },
  plugins: ['expo-font', 'expo-sqlite', 'expo-secure-store', 'expo-apple-authentication'],
  web: { name: 'PocketFX', favicon: './assets/favicon.png' },
};
export default config;

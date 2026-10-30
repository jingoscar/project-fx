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
    // Only opt-in Apple sync sends data off the device: account ID, Apple email, and trip/expense records. Never used for tracking.
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: [
        'NSPrivacyCollectedDataTypeEmailAddress', 'NSPrivacyCollectedDataTypeUserID',
        'NSPrivacyCollectedDataTypePurchaseHistory', 'NSPrivacyCollectedDataTypeOtherUserContent',
      ].map(type => ({
        NSPrivacyCollectedDataType: type, NSPrivacyCollectedDataTypeLinked: true, NSPrivacyCollectedDataTypeTracking: false,
        NSPrivacyCollectedDataTypePurposes: ['NSPrivacyCollectedDataTypePurposeAppFunctionality'],
      })),
      NSPrivacyAccessedAPITypes: [
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults', NSPrivacyAccessedAPITypeReasons: ['CA92.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryFileTimestamp', NSPrivacyAccessedAPITypeReasons: ['0A2A.1', '3B52.1', 'C617.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryDiskSpace', NSPrivacyAccessedAPITypeReasons: ['E174.1', '85F4.1'] },
        { NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategorySystemBootTime', NSPrivacyAccessedAPITypeReasons: ['35F9.1'] },
      ],
    },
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

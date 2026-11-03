import type { ExpoConfig } from 'expo/config';

const bundleIdentifier = process.env.IOS_BUNDLE_ID || 'com.jwgconsulting.pouchy.app';
const config: ExpoConfig = {
  name: 'Pouchy',
  slug: 'pouchy',
  version: '1.0.0',
  scheme: 'pouchy',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  platforms: ['ios', 'web'],
  ios: {
    bundleIdentifier,
    appleTeamId: '7PM3FT67TF',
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
      PouchyAppGroup: `group.${bundleIdentifier}`,
      PouchyProProduct: process.env.IOS_PRO_PRODUCT_ID || `${bundleIdentifier}.pro`,
    },
  },
  plugins: ['expo-font', 'expo-sqlite', 'expo-secure-store', 'expo-apple-authentication', ['expo-image-picker', {
    photosPermission: 'Pouchy uses a photo you choose as a trip background. Photos stay on your iPhone.',
    cameraPermission: 'Pouchy can use a photo you take as a trip background. Photos stay on your iPhone.',
    microphonePermission: 'Pouchy never records audio. iOS requires this note because the photo picker can also open the camera.',
  }]],
  web: { name: 'Pouchy', favicon: './assets/favicon.png' },
};
export default config;

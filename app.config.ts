import type { ExpoConfig } from 'expo/config';

const bundleIdentifier = process.env.IOS_BUNDLE_ID || 'com.jwgconsulting.pouchy.app';
const channel = process.env.EXPO_PUBLIC_RELEASE_CHANNEL;
if (channel && channel !== 'internal' && channel !== 'app-store') throw new Error('EXPO_PUBLIC_RELEASE_CHANNEL must be internal or app-store.');
const config: ExpoConfig = {
  name: 'Pouchy',
  slug: 'pouchy',
  version: '1.0.0',
  scheme: 'pouchy',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  icon: './assets/icon.png',
  platforms: ['ios'],
  ios: {
    bundleIdentifier,
    appleTeamId: '7PM3FT67TF',
    supportsTablet: false,
    usesAppleSignIn: true,
    // Xcode switches aps-environment to production when exporting for the App Store.
    entitlements: { 'com.apple.security.application-groups': [`group.${bundleIdentifier}`], 'aps-environment': 'development' },
    // Off the device only with opt-in: Apple sync sends account ID, Apple email, and trip/expense records; rate alerts send a
    // push token, currency pair and time zone. Never used for tracking.
    privacyManifests: {
      NSPrivacyTracking: false,
      NSPrivacyCollectedDataTypes: [
        ...[
          'NSPrivacyCollectedDataTypeEmailAddress', 'NSPrivacyCollectedDataTypeUserID',
          'NSPrivacyCollectedDataTypePurchaseHistory', 'NSPrivacyCollectedDataTypeOtherUserContent',
        ].map(type => ({ type, linked: true })),
        // The rate-alert push token is stored without any account link.
        { type: 'NSPrivacyCollectedDataTypeDeviceID', linked: false },
      ].map(({ type, linked }) => ({
        NSPrivacyCollectedDataType: type, NSPrivacyCollectedDataTypeLinked: linked, NSPrivacyCollectedDataTypeTracking: false,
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
      NSPhotoLibraryAddUsageDescription: 'Pouchy saves a story image or video to Photos only when you choose Save in the share sheet.',
      PouchyAppGroup: `group.${bundleIdentifier}`,
      PouchyProProduct: process.env.IOS_PRO_PRODUCT_ID || `${bundleIdentifier}.pro`,
    },
  },
  plugins: ['expo-font', 'expo-sqlite', 'expo-secure-store', 'expo-apple-authentication', ['expo-image-picker', {
    photosPermission: 'Pouchy uses a photo you choose as a trip background. Photos stay on your iPhone.',
    cameraPermission: 'Pouchy can use a photo you take as a trip background. Photos stay on your iPhone.',
    microphonePermission: 'Pouchy never records audio. iOS requires this note because the photo picker can also open the camera.',
  }]],
};
export default config;

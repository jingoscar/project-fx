# Project instructions

## Verification

- Do not run, drive, or screenshot the app in the iOS Simulator, and do not add or run XCUITests to check UI changes. The owner tests on device/simulator themselves.
- Verify changes with `npm run typecheck` and `npm test` only.

## Platforms

- Pouchy is iOS-only. There is no web/browser build: do not add `.web.*` files, `Platform.OS === 'web'` branches, `react-native-web`, or browser testing.

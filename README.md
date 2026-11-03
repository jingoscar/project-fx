# Pouchy

A React Native + Swift iPhone app for fast currency conversion and offline-first trip spending. Poppins typography, black/white surfaces, and an electric-blue accent.

## Run

Requires Node 22+, Xcode, and CocoaPods (Ruby 3 recommended). The repository owns its `ios/` project, including the widget target.

```sh
npm ci
cd ios && pod install && cd ..
npm run ios
```

For the browser companion (IndexedDB persistence, no native purchases or Apple sign-in):

```sh
npm run web
```

Start with your home currency. Convert without an account, then **Save expense → create/select a trip → choose a category → Confirm**. No demo trips or fabricated rates are inserted. First use without a network requires a manual rate or an explicitly unconverted expense. Same-currency conversion always works offline.

## Implemented

- Daily Frankfurter reference rates, validated pair/date, persistent cache, manual rates, fee estimates and quoted-conversion comparison.
- Decimal-safe money calculations, currency minor units, captured historical conversions, actual-charge overrides and explicit unconverted entries.
- Trips (three on the free tier), destinations, optional budgets, category totals, a Passport of every trip, expense editing/deletion and undo. Each trip takes a color from its first destination.
- SQLite on iOS; atomic IndexedDB transactions on web. Confirmed saves survive relaunch.
- Optional native Apple/Supabase authentication, account-isolated records, guest import, atomic outbox, idempotent revision-checked RPCs, paginated changes and visible conflicts.
- Swift WidgetKit extension: a Rate widget (pick a saved pair and a trip in Edit Widget; free small/medium, Pro large and Lock Screen rectangular/inline) and a Trip widget (small/medium) that opens its trip. App Group snapshot, the widget refreshes the daily reference itself, privacy default (hiding trip spend removes every amount but keeps trip names and dates), validated deep links.
- Swift StoreKit 2 non-consumable purchase, verified entitlements, transaction updates, restore and revocation reconciliation.
- Pro (one-time purchase): unlimited trips, Passport world map with countries/continents/days away, five-chapter trip story with three share-card designs (redacted PNG on iOS), budget pacing with a daily allowance and per-category budgets, the converted price in up to three starred currencies, large and Lock Screen widgets, and formatted CSV export. The free tier creates up to three trips; reaching the limit only gates *creating* a trip, never reading or editing one. Basic JSON data export remains free.
- Account-deletion Edge Function with Apple reauthentication/token revocation. Guest data can be erased independently.

## Configure real services

Copy `.env.example` to `.env`. Only the Supabase URL and publishable key belong in `EXPO_PUBLIC_*`. **Never place a service-role key, Apple signing key or client secret in the app.**

### Supabase / Apple sign-in

1. Create a Supabase project in an appropriate region.
2. Apply `supabase/migrations/202610120001_ledger.sql`. Enable Apple auth for the app bundle identifier.
3. Set the public URL/key in `.env` and rebuild the app.
4. Deploy `supabase/functions/delete-account` with `supabase functions deploy delete-account --use-api`. `supabase/config.toml` keeps gateway JWT verification on for it. Configure server-only secrets: `APPLE_CLIENT_ID` (app bundle id), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, for example `supabase secrets set APPLE_PRIVATE_KEY="$(cat AuthKey_XXXX.p8)"`. Until they are set, the function answers signed-in callers with `503 not_configured` and the app explains that deletion isn't switched on yet; nothing is deleted. Supabase supplies the project/service credentials to the function.
5. Test sign-in, token refresh, two-device guest import, account switching and deletion on real devices before distributing.

Sync runs on launch/foreground and after writes, or via **Settings → Sync now**. Every Apple sign-in automatically merges this device's guest trips and expenses into the account without an import prompt. Existing local account records are not overwritten, repeat imports do not duplicate records, and guest originals remain until explicitly erased. Network errors leave the outbox intact. Conflicting edits are not overwritten: Settings shows both versions and lets you export the local version before accepting the remote one.

The database locks a per-account revision counter inside each write transaction so a pull cursor cannot skip a late commit. Table writes are not granted to app users; the ownership-checking RPC is the mutation path. Tombstones and receipts are retained: define/test a compaction policy before introducing retention limits.

### iOS identity, widget and StoreKit

The development defaults are `com.jwgconsulting.pouchy.app`, `group.com.jwgconsulting.pouchy.app`, and `com.jwgconsulting.pouchy.app.pro`. These are **provisional identifiers**, not registered claims.

- Select your Apple Developer team for both targets in `ios/Pouchy.xcworkspace`.
- Register the app and widget identifiers, enable Sign in with Apple, and give both targets the same App Group.
- If changing identifiers, update `app.config.ts`, both target build settings, both entitlements, both Info.plists, and the product id consistently. The committed native project is not automatically rewritten by environment variables.
- Create a **non-consumable** App Store Connect product matching `PouchyProProduct` in the app Info.plist. Price is loaded from StoreKit, never hardcoded.
- `native-widget/PouchyWidget.swift` is the widget source; `ruby scripts/wire-widget.rb` copies it and font resources into the owned Xcode target. The generated target is committed.
- Do not run `expo prebuild --clean`: it would delete owned native wiring. If deliberately regenerating, reapply deployment target 17.0, widget wiring, entitlements and signing, then reinstall pods.

There is no production Pro bypass. Missing native modules, unavailable products and unconfigured accounts are visibly reported, not silently simulated.

## Quality commands

```sh
npm run typecheck
npm test
npm run build:web
npm run build:ios
xcodebuild -workspace ios/Pouchy.xcworkspace -scheme Pouchy \
  -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath ios/build CODE_SIGNING_ALLOWED=NO
```

The native UI persistence test uses the `PouchyChecks` scheme and an explicit Metro URL at port 8082:

```sh
NODE_OPTIONS=--dns-result-order=ipv4first npx expo start --dev-client --localhost --port 8082
# In another terminal, using a booted iPhone simulator:
xcodebuild test -workspace ios/Pouchy.xcworkspace -scheme PouchyChecks \
  -destination 'platform=iOS Simulator,id=YOUR_SIMULATOR_UUID' \
  -parallel-testing-enabled NO -test-timeouts-enabled YES \
  -maximum-test-execution-time-allowance 180 CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=-
```

Use an isolated simulator for UI checks: the test creates an ordinary local trip/expense to confirm persistence. Deno validates the server function separately with `deno check --node-modules-dir=none supabase/functions/delete-account/index.ts`.

Tests cover decimal/rounding contracts, local revisions/outbox/import, and actual PostgreSQL execution of the migration with account isolation, forbidden direct writes, retries and conflicts (PGlite).

`npm run build:ios` validates the JavaScript/Hermes export; it is **not** a signed archive. Use Xcode Archive/TestFlight with your signing team for distribution.

## Shipping a build

```sh
npm run release:check        # versions, signing team, privacy manifest, .env values
npm run release:bump         # before every upload after the first: raises the app AND widget build number together
```

Then archive `ios/Pouchy.xcworkspace` (scheme Pouchy, Any iOS Device) in Xcode and upload from the Organizer. `.env` must be present when archiving because `EXPO_PUBLIC_*` values are built into the bundle.

`site/` holds the public home, privacy and support pages. Host the folder on any static HTTPS host, then set `EXPO_PUBLIC_PRIVACY_URL` and `EXPO_PUBLIC_SUPPORT_URL` in `.env` and enter the same URLs in App Store Connect. Keep `privacy.html` in step with `ios/Pouchy/PrivacyInfo.xcprivacy`, the `privacyManifests` block in `app.config.ts` and the App Privacy answers.

## Release gates / known limitations

- Apple/Supabase credentials are not included. Live cross-device sync, deletion, StoreKit sandbox purchase/refund and physical-device widget/privacy behavior need configured integration testing.
- Device-local custom fonts and normal text scaling are enabled. Full VoiceOver, large Dynamic Type, contrast, small-screen performance and battery testing remain release gates.
- No guarantees of continuous widget/background refresh; widget rates come from the latest app snapshot.
- English UI with locale-aware input; stored currency amounts format with explicit ISO codes. The launch currency picker is a curated list, not all provider currencies.
- Account sign-out keeps local account data isolated for the same user to recover. Guest originals imported into an account are not automatically deleted. Remote deletion cannot immediately erase an offline device; backup retention and remote-cache lifecycle must be finalized before release.
- Hosting `site/` and setting its URLs, App Privacy answers matching the privacy manifest, provider terms, App Store screenshots, icon/name availability and review notes are owner release requirements.
- The current Expo dependency tree reports upstream npm advisories. Audit suggestions downgrade Expo/React Native across incompatible major versions; do not use `npm audit fix --force`. Resolve or assess these against the pinned SDK before release.

The original app icon can be regenerated on macOS with `swift scripts/generate-icon.swift`. Poppins is bundled under its SIL Open Font License in `assets/fonts/OFL.txt`; the Expo starter's MIT license is retained in `LICENSE`.
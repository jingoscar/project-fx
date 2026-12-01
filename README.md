# Pouchy

A React Native + Swift iPhone app for fast currency conversion and offline-first trip spending. Poppins typography, black/white surfaces, and an electric-blue accent.

## Run

Requires Node 22+, Xcode, and CocoaPods (Ruby 3 recommended). The repository owns its `ios/` project, including the widget target.

```sh
npm ci
cd ios && pod install && cd ..
npm run ios
```

Start with your home currency. Convert works without an account. Keeping records needs **Sign in with Apple**; then **Save expense → create/select a trip → choose a category → Confirm**. No demo trips or fabricated rates are inserted. First use without a network requires a manual rate or an explicitly unconverted expense. Same-currency conversion always works offline.

## Implemented

- Daily Frankfurter reference rates, validated pair/date, persistent cache and manual rates.
- Decimal-safe money calculations, currency minor units, captured historical conversions, actual-charge overrides and explicit unconverted entries.
- Trips (three on the free tier), destinations, optional budgets, category totals, a Passport of every trip, expense editing/deletion and undo. Each trip takes a color from its first destination.
- Date ranges (trip dates, a piggybank's saving period) use one tile and one calendar: tap the start, then the end. While the end is pending, earlier days are unavailable and Done waits; closing early keeps the previous dates. The calendar's glass lifts out of the tapped tile, settles with a short jelly wobble and returns into the tile on close; single-date pickers and the first-run currency hint share the same motion (`src/components/GlassBubble.tsx`). Reduce Motion uses fades.
- SQLite on iOS. Confirmed saves survive relaunch.
- Records need a native Apple/Supabase account: guests use Convert only. One iPhone per account (signing in signs the others out, enforced by the server), a single ledger store that screens read directly, atomic outbox, idempotent revision-checked RPCs and paginated changes.
- A notification bell on each main screen opens a device-local error history: unread badges, expandable errors, mark as read and clear history. It keeps seven days/up to 100 errors. Routine session events, successful saves/imports, purchase statuses and rate alerts are not stored; legacy non-error/session entries are purged on load. Unexpected session loss continues in Guest with a separate persistent warning until sign-in; deliberate sign-out does not show that warning.
- Swift WidgetKit extension: Rate (pick a saved pair and trip; free small/medium, Pro large and Lock Screen rectangular/inline), Trip (small/medium), and Everyday (Pro; small/medium with a seven-day spending chart, and an upgrade message without Pro). Destination-tinted dark surfaces, prominent system-font numbers, and readable trip titles share one visual language. App Group snapshot, independent daily-reference refresh, rate trend marks, privacy controls (hiding trip spend removes every trip amount but keeps names and dates), and validated deep links remain unchanged.
- Swift StoreKit 2 non-consumable purchase, verified entitlements, transaction updates, restore and revocation reconciliation.
- Pro (one-time purchase): the Everyday ledger, unlimited trips, Passport world map with countries/continents/days away, adaptive trip mini-films with individual video/image sharing on iOS, budget pacing with a daily allowance and per-category budgets, the converted price in up to three starred currencies, large and Lock Screen widgets, and formatted CSV export. The free tier creates up to three trips; reaching the limit only gates *creating* a trip, never reading or editing one. Basic JSON data export remains free.
- On rebuilt iOS binaries, the Pro Passport preview and full-screen **Your world** are native 3D globes with crisp country surfaces, subtle lighting, dark oceans, visited colours and dashed planned borders. The first destination of the most recently started trip (excluding future/deleted trips) faces the camera. Full screen, the globe sits edge to edge behind the controls (no square crop) with an atmosphere glow and directional light, and eases to 1.4x on that destination once the particle hand-off finishes. Drag to rotate (flicks coast using Apple's deceleration projection and can be grabbed mid-spin), pinch to zoom (1–8x), and tap a country to read its trips or start a trip there. **Find a country** centres any country, including microstates represented by selectable pins, and supports non-gesture access. The 280 ms expansion and 240 ms collapse use spherical samples in the existing particle effect; particles pause when the globe settles. Reduce Motion uses fades without the travel animation. No idle auto-spin, map service, location permission or network connection is required. Older binaries keep the existing flat particle/vector explorer.
- Account-deletion Edge Function with Apple reauthentication/token revocation.
- Rates screen (tap the rate under a conversion, or long-press a favourite rate): pick and swap the pair, 1M/6M/1Y history, set your own rate for Convert, and free daily/weekly rate alerts with a confirm step. Alerts are a push around 9:00 local time with the reference rate and its change, per currency pair, no account needed. Tapping one opens Rates on that pair. Daily alerts send only when there is a newer reference rate (none on weekends or holidays); weekly ones arrive on Mondays.

### Launch splash

On a cold launch (app killed, then opened), a gold price tag drops into a black stage on its string and swings to rest. ¥ € £ ฿ roll across it and land on your home currency code, then the tag shrinks onto Convert's converted amount as the stage lifts. It takes about 0.9 s and lasts longer only while records are still opening. If they never open, it gives up after 2.5 s and shows the loading or error state rather than hiding it. A tap skips it. It never plays when returning from the background, or again in the same session (including after an account switch or error-boundary retry). Reduce Motion shows the tag with your currency and fades.

It does not play before the first-run Intro: a device-level `launch-splash` flag, outside every account, turns on once the Intro is finished and off if onboarding resets. Widget, notification and `pouchy://` launches skip straight to their target with a 0.2 s fade. The native launch screen (`SplashBackground` colour) is now black in both appearances, so the native launch screen, font loading, splash and Intro share one colour without a flash. Fixed alongside it: a cold launch from a notification tap could lose its link when no launch URL existed.

The black launch colour needs a native rebuild; until then light-mode launches flash grey before the splash. Run `npm test -- tests/launch.test.tsx` for timing, landing, skip rules, Reduce Motion and the once-per-process guard. The swing, the landing alignment on different iPhones and how the swap from the native launch screen looks need a device check.

### Everyday ledger (Pro)

Everyday is spending outside trips, in the home currency. It is a Pro feature. Free users see a preview and can log only to trips. With no trip available, the expense form says so and offers to create a trip or unlock Pro. Apple Pay purchases outside any trip stay in the device inbox, are mentioned once, and import automatically after a purchase or restore, or once a trip covers their date. Existing Everyday records are never deleted; without Pro they stay stored but closed.

First use opens a full-screen, six-step setup that builds your Everyday card as you answer, like adding a card to Wallet: home currency (the total appears), when the month starts (the 1st, or a payday from the 1st to the 28th; the period label appears), an optional budget (the meter appears), its look (colour, scene or photo; the card takes it on), Apple Pay auto-log (a badge appears), and the categories to list first in the breakdown. Finishing holds on the completed card, then the ledger's hero settles into place once. Re-running setup shows the finished card from the start. Reduce Motion replaces the slides and lift with fades. Re-run it from the ledger header or Settings. These choices stay on the device. A budget applies only while the home currency is the one it was set in.

The ledger shows one period at a time. Swipe the hero or use the arrows to move between periods, back to your first purchase. It shows the period total and daily average, and how you compare with the same point last period. A half-finished month is compared with the matching days, a finished one with the whole previous period. The budget shows what's left or how far over you are, and a bar per day. Tap a bar, a category or the "to check" card to filter the list. Each filter clears independently. Mark a named Everyday purchase **Repeats monthly** in the expense form to list its next charge under **Coming up**, a month after that merchant's latest purchase. The newest explicit mark for a merchant starts or stops it. Unconverted purchases and those valued in another home currency are disclosed and left out of totals. Reduce Motion replaces slides with fades.

Run `npm test -- tests/everyday.test.ts tests/everyday-ui.test.tsx tests/model.test.tsx tests/widget.test.ts` for periods, comparisons, budgets, repeats, filters, setup, the Pro gate and held Apple Pay purchases. Swipe feel, chart taps and the widget's Pro state need device checks after a native rebuild (the widget changed).

### Piggybanks and backgrounds (Pro, inside Everyday)

**Piggybanks** sit in the Everyday ledger. Each has a name, a goal in the home currency at creation, start and end dates, a background and optional reminders. The card and detail screen show saved versus goal, days left, the weekly amount needed (rounded up, so following it reaches the goal), and how far behind an even pace you are. **Add money** and **Take out** record dated entries with optional notes. Withdrawals can't exceed the balance. Tap an entry to remove it.

When creating a piggybank, choose **Count as Everyday spending**. This can't be changed later and the server enforces it. If on, money added is saved as an Everyday expense (category Other, the piggybank's name, linked by `piggyId`), so totals, comparisons, exports and the widget include it. Edit or delete those entries as expenses; they can't move into a trip. Withdrawals never change past spending. Deleting a piggybank removes its deposits and withdrawals, but counted spending stays in Everyday, detached from the piggybank.

**Reminders** (daily, weekly on a chosen day, or monthly on day 1 to 28, at a chosen time) are one-off local notifications. iOS delivers them even when Pouchy is closed. The soonest 48 across all piggybanks are scheduled. Opening Pouchy or changing a piggybank replaces the schedule. Reminders stop at the end date or once the goal is met. They also stop if Pouchy goes unopened past the scheduled batch, rather than repeating forever. Losing Pro clears them. Tapping a reminder opens Everyday. Reminders are scheduled on every signed-in device that opens Pouchy.

**Backgrounds**: six illustrated scenes (Mountains, Beach, City, Forest, Desert, Aurora) drawn offline with SVG, or a library photo, for the Everyday hero (ledger header > Everyday background) and each piggybank. A scrim keeps text legible. Photos are copied into the app's documents folder and only their file name is stored. A replaced photo is removed once the new choice is saved. Photos don't sync: other devices show the colour instead. Scenes sync with the piggybank.

**Deploying**: apply `supabase/migrations/202611100001_piggybanks.sql` before shipping a build that creates piggybanks. Older builds stop syncing once they pull a piggybank or deposit record, because they don't recognise those types, so update every device first. The migration validates both new record types, fixes `counts` and currency at creation, checks ownership of the piggybank for deposits and counted expenses, and still accepts detached spending after a piggybank is deleted. Rebuild iOS for the reminder scheduler (in `NotificationTapSubscriber.swift`). Older binaries keep piggybanks but schedule no reminders.

Run `npm test -- tests/piggy.test.ts tests/piggy-ui.test.tsx tests/everyday-ui.test.tsx tests/backend.test.ts` for balance and pace, reminder schedules, forms, counted spending, deletion, backgrounds and the server rules (PGlite). Delivery with the app closed, notification taps, the time picker and how the scenes look need device checks.

### Trip replay and social sharing

On iOS, **Replay** expands the trip's original card into two to six full-screen mini-films. Each has a hook, a staged reveal and a payoff over 6–8 seconds, with distinct ticket, casting, day-chart, receipt-stack, budget-comparison and end-credit compositions. The original colours and particles remain. Scripts are authored locally from recorded facts, not generated by an external service. Tap left/right to navigate, hold to pause, and swipe down or tap Close to collapse back into the card. Changing chapters starts that film's full duration; releasing a hold resumes the remaining time. Playback pauses in the background and stops at the last scene, where Replay restarts from the first chapter. VoiceOver uses manual advancement with the complete composition.

The title sequence and closing card always appear. Category casting needs three positive converted purchases across at least two categories; tied leaders share billing. The plot-twist day needs a unique peak of at least 35% across two recorded trip days (through today, excluding dates outside the trip). At most seven highest-spend days are plotted, labelled by relative trip day rather than exact date. The receipt comparison needs at least three purchases, a unique largest purchase, and a meaningful contrast (largest at least 40% of converted spending, or the rest at least twice as large); it is omitted when it repeats the category/day highlight. The budget film requires a positive budget, positive spending and no missing conversions. Sparse logs get fewer films, not fictional highlights or repeated placeholders. Future/ongoing trips are labelled accordingly.

**Share a chapter** opens a preview, never posts automatically. Share the selected chapter as a silent H.264 MP4 at its authored 6–8 second duration (1080 x 1920, 30 fps), or a PNG of the completed composition at the same size, using the system share sheet. Amounts are **included by default** and can be switched off before export without changing chapter selection. Trip names, destinations, categories, percentages, counts and relative trip days may appear; transaction names, notes, identifiers and exact dates are never sent to the renderer. Missing conversions are disclosed. Reduce Motion uses the complete still composition for playback and export.

Playback, image export and video export share one deterministic native renderer. Exported files are temporary and deleted after the share sheet returns; failed/cancelled exports clean up partial files. There is no soundtrack, whole-replay export or direct social-account integration. The existing replay/image flow remains available on older binaries and non-iOS platforms, with a rebuild notice on iOS.

The mini-film renderer uses story protocol v2 and requires a native iOS rebuild; v1 binaries safely retain the legacy replay rather than receiving incompatible scenes. Run `npm test -- tests/story.test.ts tests/story-export.test.ts tests/story-ui.test.tsx` for copy/privacy, adaptive selection, playback timing and export handling. Native rendering, MP4 playback, interrupted gestures, larger text and installed social-app destinations require manual device checks.

### Globe assets and rebuilding

The globe uses SceneKit and offline Natural Earth country meshes. `node scripts/generate-globe.mjs` regenerates the native geometry bundle and matching JS country centres/particle samples from the existing geography packages; `earcut` is a build-time-only triangulation dependency. The 1:50m source avoids invalid coarse topology and supplies more coastline detail; polygons are split at the antimeridian, holes retained, and triangles subdivided to stay above the ocean sphere. French Guiana is separate from mainland France. The bundled geometry is approximately 13 MB uncompressed; it is loaded asynchronously once and shared between globe views. This is a stylised travel globe, not a navigation/border-authority map.

Run `cd ios && pod install` before rebuilding so the new Swift files, SceneKit framework and `TravelGlobe` resource bundle enter the native target. If CocoaPods reports a Ruby encoding error, use `LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install`. Capability `globeVersion: 1` gates both globe views, leaving the old explorer available before rebuilding. Run `npm test -- tests/globe.test.ts tests/passport-map.test.ts tests/passport-map-ui.test.tsx tests/particles.test.ts` for geometry, country coverage, latest-trip focus, globe integration, search and fallback behavior. Rotation/pinch feel, country picking, visual seams, bundle loading and memory/performance require manual device checks.

## Configure real services

Copy `.env.example` to `.env`. `EXPO_PUBLIC_*` is bundled into the app: use only public configuration such as the Supabase URL/publishable key and release channel. **Never place a service-role key, Apple signing key or client secret in the app.**

### Notification history and testing diagnostics

History stores error messages only and stays on this device; it is not synced or sent to a diagnostics service. Account-specific errors are visible only in that account; generic device errors remain visible across account switches. Normal account session changes are not bugs and do not enter history. Session continuity is stored separately solely to show the "Signed out" notice after another iPhone signs in. Clearing history does not erase transactions or dismiss that warning.

Development builds record sanitized diagnostics automatically. For an internal/TestFlight build, set `EXPO_PUBLIC_RELEASE_CHANNEL=internal` before bundling and run `npm run release:check -- internal`. Release diagnostics additionally require the native test-receipt check: production or missing receipts fail closed. Auth diagnostics record event names, HTTP status and whether a token-refresh request failed, never tokens, response bodies, raw error stacks, merchant names or transaction amounts.

Before App Store submission, rebuild with `EXPO_PUBLIC_RELEASE_CHANNEL=app-store` and run `npm run release:check -- app-store` (also the default check). The check rejects an internal diagnostic configuration. App Store mode neither records nor displays testing diagnostics and purges previously stored diagnostic entries when history loads. Actionable error messages and the separate "Signed out" notice remain.

The native notification bridge **requires an iOS rebuild**, not just Metro refresh. It records foreground and tapped notifications, including cold-launch taps, and imports notifications still present in iOS Notification Centre when the app opens. iOS notifications dismissed before Pouchy can observe them cannot be reconstructed; this is not a guaranteed server delivery log. An older native build displays a rebuild notice while continuing to record in-app events.

Run `npm test -- tests/notifications.test.ts tests/notifications-ui.test.tsx tests/model.test.tsx tests/ledger.test.ts` for history/privacy/release gating, unread controls and account-transition regressions. On device, check the bell badge, large text, light/dark mode, a forced session loss followed by Guest logging, explicit sign-out, sign-in/Guest import, and foreground/cold-launch notifications. Simulator/device validation is manual.

### Supabase / Apple sign-in

1. Create a Supabase project in an appropriate region.
2. Apply every file in `supabase/migrations/` in order (`202612010001_single_device.sql` enforces one signed-in iPhone per account). Enable Apple auth for the app bundle identifier.
3. Set the public URL/key in `.env` and rebuild the app.
4. Deploy `supabase/functions/delete-account` with `supabase functions deploy delete-account --use-api`. `supabase/config.toml` keeps gateway JWT verification on for it. Configure server-only secrets: `APPLE_CLIENT_ID` (app bundle id), `APPLE_TEAM_ID`, `APPLE_KEY_ID`, `APPLE_PRIVATE_KEY`, for example `supabase secrets set APPLE_PRIVATE_KEY="$(cat AuthKey_XXXX.p8)"`. Until they are set, the function answers signed-in callers with `503 not_configured` and the app explains that deletion isn't switched on yet; nothing is deleted. Supabase supplies the project/service credentials to the function.
5. Test sign-in, token refresh, signing in on a second iPhone (the first is signed out), account switching and deletion on real devices before distributing.

Sync runs on launch/foreground, after writes and token refreshes, or via **Settings → Sync now**.

**Accounts.** Guests can convert and set preferences; trips, expenses, piggybanks, Apple Pay auto-log and the widget's trip/Everyday views need Sign in with Apple. Record screens show a sign-in card to guests, and Apple Pay purchases wait in the native inbox until someone signs in. Who is signed in is a marker stored with the records, not the auth session, so an expired token while offline keeps you in your records; status reads "Offline. Will sync later" or "Sign in again to sync" until the session is back.

**One iPhone per account.** Signing in signs every other session out (`signOut({ scope: 'others' })`, retried on the next sync if offline). Because an issued access token stays valid until it expires, `apply_record` and `pull_records` also check that the token's session still exists, so a signed-out iPhone can't upload or download with a leftover token. When an iPhone learns it was signed out this way (the server rejects its session, or its refresh token no longer exists), it erases that account from the device and returns to Convert-only with a "Signed out" notice; changes it had not uploaded are lost. An explicit **Sign out** tries one last upload, then also erases the account from the device (Settings shows how many changes are still pending). Trip photos stay on the device either way.

**Legacy guest records.** Records an older version saved as a guest are merged into the account after its first pull: records the account already has keep the account's version, deleted ones are dropped, and guest storage is then emptied. Devices that were signed in before this change keep their account (taken from the notification history's last session).

**Ledger store.** `src/data/repository.ts` owns an in-memory mirror of the open account. Every change (saves, preference edits, sync acknowledgements, pulls, merges, erasure) runs in one queue and updates the mirror right after its SQLite transaction commits, so screens always show exactly what is saved; there is no separate reload to race a save. The model reads it with `useSyncExternalStore`.

**Sync engine.** One run per account; a sync requested mid-run adds one more pass and every caller waits for it, so "Synced" is never shown over a queued change. Network requests never hold the queue. Pulled records with a queued upload keep their local version. If the server holds a newer version (only possible when a signed-out iPhone's last upload landed late), this iPhone's latest edit is re-queued on top of it; merged guest records defer to the account instead. Requests use the captured account token and a 15-second timeout; late responses cannot write into an erased account. `tests/ledger.test.ts` runs the real store and sync engine against a simulated server, including seeded random interleavings of saves, uploads, network drops, late writes and relaunches.

The database locks a per-account revision counter inside each write transaction so a pull cursor cannot skip a late commit. Table writes are not granted to app users; the ownership-checking RPC is the mutation path. Tombstones and receipts are retained: define/test a compaction policy before introducing retention limits.

### Loading and action feedback

- Rate history shows initial loading, period refresh, insufficient history, and retryable failure separately. While another period loads, any retained chart keeps its original period/date labels. Scrubbing cannot address points from a replaced dataset. **Refresh daily reference** refreshes the quote, not history; **Retry history** retries a failed history request.
- Quote requests share matching in-flight work, distinguish requested dates, retain usable saved rates, and show checking/offline status on conversion, favourites, extra currencies and expense previews. Foreground checks reuse a reference fetched within the last hour; explicit refresh bypasses that freshness check.
- Alert state belongs to its currency pair. Alert actions wait for the local read; saving and errors stay visible in the alert sheet.
- Buttons and action rows show progress for returned promises and guard repeated taps. Local navigation, typing and calculations remain immediate. Export actions, preference toggles, trip opening, Undo, sign-in and purchase flows own their pending/error state rather than using one global busy flag.
- Account changes wait for that account's records before mounting its screens. Pro decisions distinguish an unresolved entitlement from a free account. App Store failures offer retry, and wallet-import failures remain visible on the ledger.
- Apple Pay automation saves to a pending inbox before posting its notification. Each successfully imported purchase appears immediately, even if a later purchase fails. Tapping a notification opens its saved expense's ledger despite another import failure; failed batches remain available for retry without duplicating saved purchases. Preference changes cannot cancel a record refresh or restore old preference values.
- User cancellation is not an error. Cached offline data is never presented as a fresh network result. Background sync does not place a blocking spinner over the app.
- Pending controls use React Native's cross-platform `aria-busy`/`aria-disabled` props, and segmented controls expose `aria-selected`.

### Scroll-minimizing rate accessory

On iPhone with iOS 26+, scrolling toward later content (swiping up) minimizes the native tab bar and moves the rate accessory alongside the selected-tab button. Scrolling back restores the expanded bar. This applies to Trip, Passport and Settings; Convert has no accessory because its rate is already visible. Screens without enough content to scroll keep the expanded bar.

UIKit owns the transition, touch handling and Reduce Motion behavior; no JavaScript scroll animation is involved. See Apple's [tab-bar minimization](https://developer.apple.com/documentation/swiftui/tabbarminimizebehavior) and [bottom accessory placement](https://developer.apple.com/documentation/swiftui/view/tabviewbottomaccessory(isenabled:content:)).

`react-native-screens` is pinned to 4.26.2 with a `patch-package` fix for [nested navigation scroll discovery](https://github.com/software-mansion/react-native-screens/issues/4145). For the bottom edge only, it preserves UIKit's own result and Screens' existing lookup, then searches the visible screen for vertical content if decorative wrappers blocked discovery. Hidden views and horizontal scroll content are excluded from that fallback; top-edge behavior is unchanged. It requires a native rebuild, not just a JavaScript refresh. Recheck/remove the patch when upgrading Screens. `PouchyUITests.testRateAccessoryMinimizesWithContentScroll` checks collapse/restoration on scrollable content and access to Convert from every accessory tab without replacing local data.

### Rate alerts (APNs)

Alerts are stored per device push token in `public.rate_alerts` (`supabase/migrations/202611030001_rate_alerts.sql`). The app can only call `set_rate_alert`/`remove_rate_alerts`; only the service role can read the table or claim due alerts. The app hides the alert control unless Supabase is configured.

1. In the Apple Developer portal, enable **Push Notifications** on the app identifier, and create an APNs auth key (`.p8`). The app's `Pouchy.entitlements` already carries `aps-environment`; Xcode switches it to production when exporting for the App Store.
2. Apply the migration, then deploy: `supabase functions deploy send-rate-alerts --use-api` (`config.toml` turns gateway JWT verification off for it; it checks its own secret).
3. Set secrets: `APNS_KEY_ID`, `APNS_PRIVATE_KEY` (`"$(cat AuthKey_XXXX.p8)"`), `APNS_TOPIC` (the app bundle id), `APPLE_TEAM_ID` (shared with deletion), and `RATE_ALERTS_SECRET` (a long random string, e.g. `openssl rand -hex 32`). Until all are set the function answers `503 not_configured` and claims nothing.
4. Schedule it hourly (Integrations → Cron, or SQL with `pg_cron` + `pg_net`), keeping the secret in Vault. **Replace both placeholders**: `<RATE_ALERTS_SECRET>` with the exact value from step 3, and `<project-ref>` with your project ref. Left as-is, every run fails (`Bad hostname`) or the function answers 401. The 30-second timeout matters: `pg_net` gives up after 5 seconds by default, before the function has fetched rates and talked to APNs.

   ```sql
   select vault.create_secret('<RATE_ALERTS_SECRET>', 'rate_alerts_secret');
   select cron.schedule('rate-alerts', '5 * * * *', $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/send-rate-alerts',
       headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'rate_alerts_secret')),
       timeout_milliseconds := 30000)
   $$);
   ```

   `net.http_post` only queues the request, so the cron history says "succeeded" even when the function rejects it. Check the function's real answer (expect 200 and the counts below):

   ```sql
   select status_code, content, error_msg, created from net._http_response order by created desc limit 5;
   ```

Each run claims alerts that are due (9:00–11:59 local, not yet claimed today, Mondays for weekly) atomically, so overlapping runs never double-send. It fetches each pair once from Frankfurter and sends via APNs with a six-hour expiry. Development-build tokens are retried on the sandbox host, and tokens Apple reports as gone are deleted. A claimed alert that fails to send is skipped until its next slot (at most once, never repeated). The JSON response has counts only (`sent`, `skipped`, `unavailable`, `failed`, `removed`) and never includes tokens. Read it with the `net._http_response` query above.

### iOS identity, widget and StoreKit

The development defaults are `com.jwgconsulting.pouchy.app`, `group.com.jwgconsulting.pouchy.app`, and `com.jwgconsulting.pouchy.app.pro`. These are **provisional identifiers**, not registered claims.

- Select your Apple Developer team for both targets in `ios/Pouchy.xcworkspace`.
- Register the app and widget identifiers, enable Sign in with Apple, and give both targets the same App Group.
- If changing identifiers, update `app.config.ts`, both target build settings, both entitlements, both Info.plists, and the product id consistently. The committed native project is not automatically rewritten by environment variables.
- Create a **non-consumable** App Store Connect product matching `PouchyProProduct` in the app Info.plist. Price is loaded from StoreKit, never hardcoded.
- `native-widget/PouchyWidget.swift` is the widget source; `ruby scripts/wire-widget.rb` copies it and font resources into the owned Xcode target. The generated target is committed.
- Keep that source and `ios/PouchyWidget/PouchyWidget.swift` identical; the widget test checks this to prevent older source copies from removing shipped features. Xcode previews cover all nine widget/family combinations, including hidden spending, missing data, and Pro-locked states. Widget updates require rebuilding the native app; a Metro refresh does not update the extension.
- Do not run `expo prebuild --clean`: it would delete owned native wiring. If deliberately regenerating, reapply deployment target 17.0, widget wiring, entitlements and signing, then reinstall pods.

There is no production Pro bypass. Missing native modules, unavailable products and unconfigured accounts are visibly reported, not silently simulated.

## Quality commands

```sh
npm run typecheck
npm test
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

Async regressions use deferred promises and a development-only React test renderer: history loading/empty/error/retry states, out-of-order results, scrubbing during replacement, date-keyed quotes, alert pair changes, scoped action guards, account hydration, entitlement readiness, simultaneous favourites, atomic save/preferences, and local writes during delayed sync. Run `npm test -- tests/async-ui.test.tsx tests/model.test.tsx tests/rates.test.ts tests/repository.test.ts tests/sync.test.ts` for these checks. Native accessibility, StoreKit and notification flows still require device testing.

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
- Signing out (or being signed out by another iPhone) erases the account's records from the device; unsynced changes on a signed-out iPhone are lost. An offline iPhone only learns it was signed out when it next reaches the server. Backup retention must be finalized before release.
- Hosting `site/` and setting its URLs, App Privacy answers matching the privacy manifest, provider terms, App Store screenshots, icon/name availability and review notes are owner release requirements.
- The current Expo dependency tree reports upstream npm advisories. Audit suggestions downgrade Expo/React Native across incompatible major versions; do not use `npm audit fix --force`. Resolve or assess these against the pinned SDK before release.

The original app icon can be regenerated on macOS with `swift scripts/generate-icon.swift`. Poppins is bundled under its SIL Open Font License in `assets/fonts/OFL.txt`; the Expo starter's MIT license is retained in `LICENSE`.
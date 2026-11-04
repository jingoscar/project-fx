# Pouchy: product, experience, and architecture blueprint

## 1. Deliverable and boundaries

**Current assignment: implementation authorized. Product name is Pouchy (user-directed).**

The repository now contains the React Native/Expo app, owned iOS app/widget targets, local persistence, Supabase migration/deletion function, StoreKit module and tests. No hosted backend, paid product, signing identity or App Store submission has been created. The remainder of this document records the design baseline; current setup and release limitations are maintained in the repository README.

The companion artifact is `files/app-concept.html`, an original, self-contained clickable design prototype. Open it in the Browser canvas or a browser. It uses illustrative rates, fictitious Japan-trip records, and in-memory interactions that reset on reload. It is not React Native, a native widget, an authenticated service, or an App Store build.

**Product name:** Pouchy, explicitly selected by the user. Trademark, domain, and App Store availability are not checked. **Positioning:** "New places. Familiar prices." A fast price translator, a reliable trip spending log, and a personal end-of-trip keepsake.

## 2. What is confirmed

| Decision | Agreed direction |
|---|---|
| Platforms | React Native main app plus Swift iOS functionality; publish to the App Store |
| Trip currencies | Multiple currencies in one trip, totals in that trip's home currency |
| Widget | Glanceable reference rate and optional trip spend; tap into focused in-app conversion |
| Rates | Daily reference rates are sufficient for launch; cached offline use |
| Accuracy | Mid-market reference by default, optional configurable fee/markup |
| Expense creation | Conversion never logs automatically; Save opens a compact category/confirmation sheet |
| Free features | Conversion and expense tracking, up to three trips (creation-gated only; existing trips never lock) |
| Pro features | Unlimited trips, world map, trip stories and share cards, budget pacing and category budgets, multi-currency view, large/Lock Screen widgets, CSV exports (revised 2026-10-29) |
| Payment model | One-time non-consumable purchase, not a subscription or per-trip charge |
| Storage experience | Guest-first, optional account-based cross-device sync |
| Backend | Supabase |
| Sign-in | Sign in with Apple only for the first iOS release |
| Aesthetic | User rejected the earthy scrapbook palette: bold, Apple-inspired clarity, black/white with a restrained electric-blue accent |
| Typography | Poppins family explicitly requested; regular, medium, semibold and bold, bundled locally |

**Design recommendations, not additional confirmed requirements:** iPhone-first layout, one active trip per device, optional budget, free readable history and basic category totals, default-hidden widget spend, English launch UI with locale-aware numbers, no photo uploads, local recap generation. These are bounded MVP choices and remain reversible before implementation. iPad-specific layouts and Android publication are outside this release plan.

## 3. Product thesis and limits of the promise

Serve two distinct moments:

1. **At the price tag:** "What does this mean in my money?" A usable answer without sign-in, a network round trip, or a decorative animation.
2. **During and after the trip:** "What have I spent, and what did this trip feel like?" Totals first, an expressive recap later.

A converted price is not evidence that a merchant is dishonest or that an item is worth buying. Do not label prices "fair," "safe," or "scam." There is no local-price intelligence in this product.

A secondary quoted-conversion comparison can expose an exchange markup: with an illustrative reference of S$9 for JPY 1,000, a merchant's S$10 quote is S$1 above the reference, about 11.1%. Label the comparison against the reference, not against a guaranteed bank charge. Never recommend paying in one currency with a guarantee of savings.

### Proposed launch scope

**Include:** quick conversion; currency search/favorites; daily-rate caching; manually entered rate when necessary; trip creation/selection/completion; confirmed expense entry, editing and deletion; original-currency and saved-home totals; optional budget; local persistence; optional Apple/Supabase sync; small/medium Swift widgets; rich recap; one-time purchase/restore; personal-data controls; formatted CSV and share images for Pro.

**Exclude:** bank/card integrations, payments or money exchange, receipt OCR, AI recommendations, local retail-price databases, location tracking, social feeds, group bills, expense splitting, mileage/tax accounting, photo storage, automatic expense detection, Live Activities, Lock Screen widgets, subscriptions, and per-trip purchases. (Notifications were excluded at launch; opt-in daily/weekly rate alerts were added 2026-11-03.) Fee estimates and quoted-conversion comparison were removed 2026-11-03; rate details became a dedicated Rates screen (history, alerts, manual rate). Older sections below describe the original plan.

No ad SDK or tracking-based monetization. No third-party imagery or Spotify branding; borrow the general idea of a paced personal recap, not another product's visual assets.

## 4. Navigation and complete screen map

Four tabs: **Convert / Trip / Journal / Settings**. No separate dashboard before the calculator. A no-trip user can convert immediately.

```mermaid
flowchart TD
    A[First launch: confirm home currency] --> B[Convert]
    W[Home Screen widget] --> B
    B --> C[Currency picker]
    B --> D[Rate, fee and quoted-conversion details]
    B --> E[Save expense sheet]
    E --> F{Active trip?}
    F -->|No| G[Create or choose trip, retain draft]
    F -->|Yes| H[Confirm category and save]
    G --> H
    H --> I[Trip totals and expense list]
    I --> J[Expense detail, edit or delete]
    I --> K[Complete trip]
    K --> L[Free totals and story preview]
    L --> M{Verified Pro access?}
    M -->|No| N[Optional one-time paywall]
    M -->|Yes| O[Full recap and export]
    N -->|Purchase or restore| O
    N -->|Not now| I
    P[Journal: all trips] --> I
    Q[Settings] --> R[Optional Apple sign-in]
    R --> S[Confirm guest import and sync]
    Q --> T[Rates, fee, widget privacy, data controls]
```

| Surface | Content and primary action | Important alternative state |
|---|---|---|
| Welcome | Home currency suggested from locale; "Get started" | Currency suggestion is editable; no account or permission gate |
| Convert | Foreign amount, large home result, source picker, rate date, keypad, Save | No trip; offline cache; missing rate; non-positive input; very large amount |
| Currency picker | Search by code/name, favorites, recent trip currencies | Unsupported or unavailable currency is explained, not replaced |
| Rate details | Provider, observation date, checked date, fee estimate, manual override, comparison | Offline rate; quote cannot be inferred; manual value clearly marked |
| Save sheet | Trip, original amount, saved-home estimate, category chips, optional merchant/note/date | Cancel preserves draft; confirmation disabled during a save |
| New/edit trip | Name, dates, first source currency, home currency, optional budget | Creating a trip from Save returns to the retained expense draft |
| Trip | Saved total, budget if set, category summary, recent expenses, add expense | Empty; over budget; excluded unconverted entries; sync conflict |
| Expense list/detail | Search/filter, original currency, stored rate/fee, note, edit/delete | Backdated entry; known actual home charge; undo after delete |
| Journal | Active/completed trip cards; complete readable history free | First trip invitation, no artificial locked history |
| Finish trip | Confirm end date and free totals; optional story preview | Reopen trip or edit records later; completion never deletes entries |
| Recap | Five manually paced chapters; optional private share card | No entries, one entry, uncategorized-only data; no fabricated insights |
| Pro paywall | Clear benefits, StoreKit localized price, one-time purchase, Restore, Not now | Loading, pending, cancelled, unavailable, refund/revocation |
| Settings/account | Defaults, rates/fees, privacy, Apple sync, Pro, data copy/deletion | Guest, signing in, pending upload, synced, offline, needs attention |
| Widgets | Small rate card; medium rate and opt-in trip spend; ready-to-type deep link | Not configured, no rate, stale snapshot, no trip, privacy redaction |

### The conversion interaction

- The input is the foreign price; the result is the home amount. Neither an account nor a trip is needed.
- Keep the keypad and Save reachable on a standard-size iPhone; collapse decorative headers before shrinking controls.
- Source picker remembers the last choice per trip. Changing source clears the numerical draft deliberately rather than silently reinterpreting a pending purchase. Warn before discarding a dirty saved-form draft.
- No automatic animation of every digit. Use tabular numerals, a restrained result transition, and a light optional haptic.
- Price comparison mode, rate settings and arithmetic are secondary. Recommended launch input is a decimal amount, not a general expression evaluator; add arithmetic later only if observation shows repeated need.
- Save opens the confirmed compact sheet. Category is required, with "Other" as a valid choice; merchant and note are optional. Remember the last category within a trip.
- Confirm performs one local transaction and returns to the converter with a saved banner and updated trip total. Offer "View expense" and undo; a second tap or sync retry must never duplicate the entry.
- The design prototype deliberately navigates to Trip after save so the effect is easy to inspect. Production recommendation is to retain converter focus for successive purchases.

### The recap

Five original, user-paced chapters:

1. **The postcard:** trip name, period, original illustration, currencies encountered from records.
2. **The spending picture:** recorded total, entries, daily average with its denominator explained.
3. **Where it went:** category distribution; include Other and explain omitted unconverted entries.
4. **One memorable number:** largest recorded expense or busiest spending day, never invented sentiment.
5. **The keepsake:** optional share card; amounts, merchants and exact dates hidden by default.

No autoplay, forced sound, shame language, spending personality diagnosis, or assertion that a purchase created happiness. Offer a plain-text accessible recap with the same information. Generate locally and deterministically from recorded data; no AI or server-side image generation required.

## 5. Visual system

**Revised principle: the number is the interface.** User-directed revision replaces the warm green/clay/cream scheme and scrapbook styling. Aim for Apple-inspired restraint and clear hierarchy, with original artwork and Poppins rather than Apple's system typeface. Use scale, contrast, spacing and precise interaction instead of stickers, serif headings, gradients or gratuitous decoration. Recaps remain expressive through bold editorial type and data.

| Token | Direction |
|---|---|
| Surfaces | Pure white `#FFFFFF`; neutral grouped backgrounds `#F5F5F7` |
| Ink | Near-black `#111114` text and high-contrast result/recap surfaces |
| Accent | Electric blue `#0055E8` for primary actions and selected states; a lighter blue for charts on black |
| Secondary | `#64646C` secondary text on white; `#C8C8D0` on black; neutral separators `#E5E5EA` |
| Type | Poppins 400 body, 500 numerals, 600 headings/actions, 700 selected emphasis; explicit Dynamic Type scaling in React Native |
| Shape | Clean grouped surfaces, restrained radii, monochrome line icons, oversized destination typography and an original orbital graphic |
| Spacing | Consistent 4-point base; generous grouping; minimum 44-point tap targets |
| Motion | Brief transitions, optional haptics; respect Reduce Motion and no mandatory audio |

No flags as the only currency identifiers: currencies and countries are not interchangeable. Currency code must remain visible where symbols could be ambiguous. Prototype SGD symbols are contextual; production amount components always provide unambiguous currency/accessibility labels.

Dynamic Type must not hide keypad actions. At large accessibility sizes allow scrolling/reflow rather than shrinking text. Support VoiceOver focus after sheets and save feedback, increased contrast, reduced motion, and non-color status cues. Verify Poppins digit metrics rather than assuming tabular figures are supported; use stable amount containers. Define dark equivalents before release, or deliberately ship a fully legible light theme without pretending dark coverage exists.

The prototype bundles unmodified Poppins font files from the Google Fonts repository with the SIL Open Font License in `files/fonts/OFL.txt`. The app build must bundle the selected weights in the main iOS target and widget extension as needed, retaining the license. Apple-owned authentication/payment sheets retain their native platform typography.

**Prototype coverage:** eight navigable design areas, expense-confirmation/category sheet, all-expenses list, five recap chapters, private share-card preview, Pro/restore explanation, new-trip layout, guest/account explanation, first launch, two widget sizes, fee adjustment, offline/missing-rate states. CRUD beyond adding a sample expense, actual exports, manual-rate entry, and quoted-conversion comparison are specified here but not implemented in the visual concept.

## 6. Money and rate correctness contract

| Topic | Proposed behavior |
|---|---|
| Source of truth | Original expense amount/currency plus an explicit conversion snapshot, never today's rate joined onto historical records |
| Amount storage | Integer minor units with currency metadata; transport large values as strings, not unsafe JS numbers |
| Computation | Decimal arithmetic for rates/fees, round once to destination minor units using an explicitly tested half-up policy |
| Currency precision | Respect zero-, two-, and three-decimal currencies; do not assume every currency has cents |
| Input | Locale-aware decimal parsing, reject ambiguous pasted formats, non-finite/negative expenses and overflow; propose a 12-integer-digit bound with explicit error |
| Fee | Default zero; propose 0-25% with decimal input, applied after reference conversion; explain this is an estimate, not a merchant quote |
| Same-currency | Identity conversion offline, no FX fee applied |
| Recorded total | Sum individually rounded stored home amounts; no revaluation when rates, fees or user defaults change |
| Trip home | Capture at trip creation; after the first expense, keep immutable for MVP. New profile default affects new trips only |
| Actual card amount | Allow explicit correction to a known charged home amount; retain reference snapshot and label actual versus estimated |
| Backdating | Prefer an observation on/before expense date; never silently substitute current rates as historical. If unavailable, request an explicit manual estimate |
| Editing | Merchant/category/note/date-only edits retain financial snapshot; amount/currency changes require an explicitly reviewed replacement conversion |
| Missing rate | Never assume 1 or show a zero total. Offer manual entry or save an explicitly unconverted expense, excluded and counted in totals until resolved |
| Manual rate | Require positive bounded decimal and visible "manual" label; never silently overwrite with the next automatic refresh |
| Rate refresh | Cached answer immediately; check provider in background on foreground/pair change when last checked is older than the configured interval |
| Date semantics | Store provider observation date separately from successful fetch time; do not describe daily rates as live |
| Offline | Show saved rate date and offline status; no unannounced substitution of a different provider/date |
| Old observations | Proposed warning after more than 3 calendar days; require acknowledgment/manual rate for expense save after more than 7. Weekend/holiday age is not called a provider failure |
| Budget | Optional, non-negative, in trip-home units; no punitive alert or tracking lock after overspend |
| Day grouping | Store occurrence instant, entry-local date and timezone/offset; historical daily buckets do not move when the device travels |
| Average | Inclusive trip dates; for an ongoing trip use elapsed trip days, capped at the end date, minimum one; disclose incomplete logs |
| Cross-trip totals | Do not add trips with different home currencies into one unexplained lifetime amount |

**Provider recommendation:** Frankfurter daily reference data behind a narrow RateProvider interface, with source/date provenance. Its current documentation describes daily mid-market/reference data, provider attribution and commercial use subject to the underlying provider terms. Do not claim universal real-time coverage. Verify launch currencies, license/attribution, precision, uptime handling and published-date behavior in an implementation spike. Unsupported pairs remain explicitly unavailable.

Use only currency pair/date in provider requests, never user amounts, expense notes or trip identifiers. MVP can use the public API without a credential-bearing proxy. Introduce a backend cache only if volume, licensing or reliability requires it; do not expose a future provider's secret key in the app. Example prototype rates are not provider data.

### Product acceptance targets, not delivery estimates

- Cached amount-to-result feedback: p95 within 100 ms on the oldest supported test device, measured without network dependency.
- Warm widget-to-editable converter: p95 within 1 second on the test matrix; separately measure cold launch with a provisional 2-second target. These are goals, not guarantees.
- From a completed amount: Save, category selection if needed, Confirm; no mandatory merchant typing.
- No lost confirmed local expense after app termination, network loss, failed sync or cancelled login.
- No duplicate entry after double-tap, repeated request, crash recovery or retry.
- Monetary totals remain unchanged after rate refresh or category/note edits.

## 7. Architecture recommendation

**Choose React Native + TypeScript, Expo modules/development builds, and an explicitly owned iOS project.** Bootstrap once, commit the native project, and maintain the Swift extension in source control. Do not depend on Expo Go for native integration, or on regenerating an unmanaged extension with `prebuild --clean`. Native target wiring must survive a clean checkout. Pin a mutually compatible stable Expo/RN/native dependency set at implementation time.

Most screens, navigation, domain rules, recap generation and offline sync orchestration are TypeScript. Swift owns the WidgetKit/SwiftUI extension, App Group snapshot module and StoreKit 2 integration. Use a maintained Apple authentication integration rather than writing OAuth UI.

```mermaid
flowchart LR
    UI[React Native screens] --> D[Typed domain services]
    D --> DB[(SQLite: local records + outbox)]
    D --> R[RateProvider + local cache]
    R --> FX[Daily reference provider]
    DB --> S[Foreground sync worker]
    S --> A[Supabase Auth: Apple]
    S --> PG[(Supabase Postgres + RLS + sync RPCs)]
    D --> BR[Swift App Group snapshot module]
    BR --> WG[SwiftUI / WidgetKit extension]
    WG -->|validated deep link| UI
    D --> SK[Swift StoreKit 2 module]
    SK --> AS[App Store]
```

| Concern | Choice and reason |
|---|---|
| Local persistence | SQLite transactions and migrations, rather than serializing the ledger to AsyncStorage |
| Navigation | One consistent React Navigation setup; typed routes and allowlisted deep links |
| Forms | Small typed forms with explicit domain validation; no network needed to save locally |
| Auth/session | Supabase + native Sign in with Apple; secure session storage adapter backed by Keychain, sized/tested for tokens |
| Sync | Explicit outbox, idempotent mutation RPC and change feed; Supabase alone is not an offline-sync engine |
| Backend access | RLS plus least-privilege grants; no unauthenticated ledger access |
| Purchases | Swift StoreKit 2 verified transactions and current entitlements; no local boolean unlock |
| Exports | Local CSV serializer and local image generation through the iOS share sheet; defend against spreadsheet formula injection |
| Rendering | Locally bundled Poppins, reusable tokens/components and original local illustrations; no network-loaded UI assets |
| Observability | Explicit recoverable errors and optional privacy-conscious crash diagnostics; never capture financial records or auth tokens |
| Deployment | Local Xcode/TestFlight first; hosted build automation optional, not a prerequisite |

### Proposed repository shape (not created)

```text
app.config.ts
src/
  app/                 navigation, lifecycle, deep-link handling
  features/            onboarding, convert, trips, recap, account, pro
  components/          amount, currency picker, cards, sheets, states
  theme/               accessible tokens and original illustrations
  domain/              money, snapshots, summaries, validation
  data/                SQLite schema/migrations and repositories
  services/            rates, auth, sync, purchases, exports, widget
modules/
  travel-native/       typed Swift modules for snapshot and StoreKit
ios/
  app target + widget extension, entitlements, shared native models
supabase/
  migrations/          schema, grants, RLS, sync functions
  tests/               account-isolation and concurrency tests
tests/                 domain, integration and app journeys
```

### Data model

- **Profile:** account id, new-trip home default, preferences; guest preferences stay local.
- **Trip:** UUID, owner id when synced, title, start/end local dates, home currency, optional budget in minor units, active/completed status, revision, tombstone.
- **Expense:** UUID, trip id, owner id, original minor units/currency, nullable saved-home minor units, conversion status, decimal reference rate, reference date/provider, captured fee, manual/actual flags, category, optional merchant/note, occurrence instant/local date/timezone, revision, tombstone.
- **Rate snapshot/cache:** pair, decimal rate, observation date, fetched-at instant, provider and manual/source flags. No user-owned financial history can be rewritten by refreshing this table.
- **Outbox:** operation UUID, account namespace, record id/type, expected base revision, payload, attempts and visible error state.
- **Sync change log:** account-scoped revision and changed record/tombstone; pagination with a committed cursor.
- **Widget snapshot:** schema version, pair, sample amount and result, observation date, snapshot-written time, selected local trip id, totals only when enabled, redaction state.

### Guest migration and sync correctness

1. Guest records exist only locally; do not silently create anonymous Supabase accounts.
2. Apple sign-in obtains a Supabase session; ask before attaching this device's guest trips to the account.
3. Preserve UUIDs. Import is idempotent and retryable, and local records remain intact until acknowledged.
4. Every save commits the record and outbox entry in the same SQLite transaction.
5. Apply mutations with expected base revision and unique account/operation id. Server assigns revisions, not device clocks.
6. A change feed uses a per-account revision serialized through the mutation transaction, so a late commit cannot be skipped by a cursor. Pull merges and cursor advancement commit atomically.
7. Independent creates merge automatically. Conflicting edits to the same record show both versions; never silently overwrite a monetary amount. A rejected operation remains visible for resolution.
8. Deletes create tombstones. Keep them for MVP until a tested full-resync/compaction protocol exists; an old offline device must not resurrect deleted records.
9. Client roles cannot bypass mutation/version checks with direct writes. RPCs verify ownership, parent-trip ownership, immutable owner fields and payload bounds. RLS/grants apply to every exposed table/view; review any elevated function separately.
10. Separate local databases/namespaces for guest and each account. Switching users must not expose or upload a previous user's records. Sign-out offers sync/export before removing local account data; preserve pending data only in its protected account namespace until that same user signs in again.
11. Do not merge trips by name/date or deduplicate real purchases by equal amount; repeated legitimate purchases are valid.
12. Sync on foreground, after writes and manual retry with backoff. Do not promise guaranteed background sync while iOS suspends the app.

### Widget contract

- SwiftUI widget runs without the React Native runtime. App writes an atomic, schema-versioned snapshot in an App Group; widget reads only that snapshot.
- Publish snapshots after local save/delete, rate change, selected-trip change, successful sync and privacy change. Request a timeline reload, but never promise immediate system refresh.
- Small: selected pair, familiar sample amount, converted amount, observation date, tap target. Medium: the same plus optional active-trip spend.
- Example route shape: `pouchy://convert?trip=<uuid>&source=JPY`. Scheme is provisional pending app identity. Validate the route and local trip access; never encode credentials or expense notes. Unknown/deleted-trip links open a safe converter with an explanation.
- Cold and warm links focus the amount input. A link must never save an expense. If an unsaved in-app form exists, protect the draft.
- Default to hidden spend; no merchant/note in widget payload. Clear/redact the shared snapshot immediately on sign-out/account deletion and request reload. Disclose that previously rendered system snapshots may remain until iOS refreshes them.
- Do not fetch live rates from each widget timeline in MVP. The widget says when its rate was observed and can explicitly direct users to open the app to refresh.
- Validate App Groups, entitlements, signing, extension bundle id, target embedding and deep links on a physical device. Simulator success alone is insufficient.

## 8. Monetization and privacy

**Free forever to use:** calculator, rates/fee settings, up to three trips with full expense CRUD, overall budgets, basic totals/category breakdown, readable and editable full history (never locked, whatever the trip count), small/medium widgets, and recommended free account sync. Personal-data access/deletion are not Pro features.

**One-time Pro:** unlimited trips, world map and travel stats, rich recap chapters with three styled share-card designs, budget pacing and per-category budgets, the multi-currency view, large and Lock Screen widgets, and formatted CSV exports. A plain machine-readable personal-data copy remains free; it is distinct from the convenient designed/reporting export.

Show the paywall only after an intentional Pro action or in Settings. The free preview must include real trip total and a clearly identified sample chapter, not obscure the user's existing data. Price is not decided here and must come from StoreKit's localized product metadata. Do not promise perpetual cloud storage in "lifetime" copy.

Purchase state machine: loading product -> available -> purchasing -> verified/pending/cancelled/failed. Verified non-consumable transactions unlock Pro; pending or unverified transactions do not. Listen for updates/revocation and finish transactions after delivery. Reconcile current entitlements on launch/foreground and explicit restore, including offline behavior. Restore uses the App Store account, not Supabase identity; do not require app sign-in to restore.

Cloud and rate costs recur even with one-time revenue. Keep images/recaps local and defer uploads/AI; model backend cost per active account, retention, support and provider usage before choosing price. Do not silently introduce a subscription to resolve economics.

Deletion: allow in-app initiation, reauthentication where appropriate, deletion of owned cloud data and auth identity, a clearly stated backup-retention policy, Apple token revocation as required, local purge and widget clearing. Other offline devices must purge on their next authenticated contact; no false instant-remote-erasure promise.

## 9. App Store and engineering release gates

| Gate | Evidence required during the future build |
|---|---|
| Product completeness | No prototype buttons, fabricated rates or fake purchase success in release |
| Money tests | JPY/USD/KWD precision, locale parsing, fee rounding, same-currency identity, snapshots, overflow and backdated rates |
| Offline tests | No initial rate, failed refresh, aged/weekend cache, app killed during save, outbox survives relaunch |
| Sync tests | Two accounts cannot read/write each other's rows; cross-owner parent spoof rejected; import retry, conflicting edits, tombstones, sign-out and account switch |
| Widget tests | Cold/warm deep links, deleted trip, unavailable cache, device privacy setting, actual extension installation and refresh |
| StoreKit tests | Buy, cancel, pending, unavailable product, restore on another device, offline entitlement, refund/revocation |
| Recap/export tests | Empty/single-entry/incomplete logs, deterministic totals, redacted shares, CSV escaping/formula safety, temp-file cleanup |
| UX/accessibility | Small-screen reachability, Dynamic Type, VoiceOver, contrast, reduced motion, currency labels and haptics setting |
| Privacy/legal | Real privacy/support URLs; actual SDK data inventory; App Privacy responses and required-reason API manifests; data export/deletion |
| Distribution | Apple Developer team, bundle ids/App Group/signing, App Store Connect product, screenshots, age rating, export compliance and TestFlight |
| Review access | Reviewer can explore guest flow and test account/Pro behavior; backend reachable; clear review notes |
| Submission | Current Xcode/SDK and submission requirements verified at release; no hardcoded stale deployment-version claim |

These are acceptance requirements, not completed tests. App Store approval is an external review decision.

## 10. Dependency-aware work plan

| Todo | Deliverable | Prerequisites |
|---|---|---|
| Define product requirements | Confirmed decisions and correctness contract above | None |
| Draft UX and visual system | Screen map, tokens, clickable local concept and state inventory | Requirements |
| Specify app architecture | Native boundaries, schema/sync, rates, privacy and purchases | Requirements |
| Implement iOS MVP (deferred) | Incremental slices below, after separate authorization | UX and architecture |
| Verify and prepare release (deferred) | Gate evidence, TestFlight and submission materials | Implementation |

Proposed build slices, without time estimates:

1. Native feasibility spike: React Native development build, Swift widget target, App Group round trip, deep link, StoreKit test product, Apple sign-in configuration. Verify platform wiring before building polished screens.
2. Vertical offline slice: home selection -> cached converter -> create trip -> confirm/save expense -> persisted total after relaunch. Domain tests first.
3. Complete core utility: rate provenance, missing/manual/aged-rate states, comparison, fee, edits/deletes, budgets, journal and accessibility.
4. Cloud slice: Supabase schema/grants/RLS, Apple guest import, durable outbox, conflict handling, deletion and account isolation.
5. Premium slice: original recap, share redaction, formatted exports, real StoreKit purchase/restore.
6. Release hardening: native-device cases, measurable UX targets, privacy/legal content, TestFlight and App Store assets.

## 11. Risks and decisions for the next review

- **Adoption:** will travelers remember to log? Observe the full save-sheet flow with realistic one-handed tasks; do not solve this by silently logging comparisons.
- **Pro demand:** recap-only willingness to pay is unproven. Validate against a real sample story before setting a one-time price. Do not invent market evidence.
- **Recurring costs:** account sync is materially more involved than local storage. Test cost and operational assumptions before promising unlimited hosted history.
- **Rate reliability:** daily references are accepted, but coverage and freshness differ. Validate target travel currencies before making store claims.
- **Scope:** treat the platform floor, English-first/iPhone-first launch, budget, fee/input bounds and rate-age thresholds as proposed defaults for review, not user-confirmed facts.
- **Identity:** final name, app icon, bundle identifiers, developer team and product id remain undecided.
- **Distribution inputs:** Supabase project/region, Apple entitlements, published privacy/support URLs and IAP pricing are future owner-provided configuration, not blockers to this design deliverable.

## 12. Source references

Documentation reviewed for this blueprint; recheck at implementation/release:

- [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/): digital feature purchases, restoration, accurate metadata, privacy and review readiness.
- [Apple WidgetKit: keeping a widget up to date](https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date): system-controlled timeline model. The documentation endpoint requires its interactive renderer; detailed refresh limits are not asserted here.
- [Apple account deletion guidance](https://developer.apple.com/help/app-review/guideline-reference/5-1-1-account-deletion): use together with the full App Review privacy guidelines.
- [Expo Modules API](https://docs.expo.dev/modules/overview/): Swift native modules and React Native integration.
- [Supabase React Native Auth quickstart](https://supabase.com/docs/guides/auth/quickstarts/react-native): supported integration path, not an offline-sync implementation.
- [Supabase Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security): grants, policies, ownership and isolation tests.
- [Frankfurter documentation](https://frankfurter.dev/): daily/reference rates, source attribution, provider terms and coverage.

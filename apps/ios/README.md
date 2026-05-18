# apps/ios — Ridgeline Health (SwiftUI)

Patient-facing native iOS app. Lists appointments and surfaces a "Pay copay"
button that opens the PaySponge-hosted checkout in a Safari View Controller.

## Layout

- `Package.swift` + `Sources/ReadbackCore/` — Swift package that holds models,
  networking, and config. **Unit-test this with `swift test` headlessly.**
- `Tests/ReadbackCoreTests/` — JSON contract tests that decode fixtures shaped
  exactly like the dashboard's API responses.
- `ReadbackHealth/` — the iOS app target. To open in Xcode you'll need to
  generate an `.xcodeproj` (see below) — we don't commit one because Xcode
  serializes a lot of derived state.

## First-time setup on macOS

```bash
brew install xcodegen   # one-time
cd apps/ios
swift test              # runs ReadbackCoreTests headlessly (no simulator)
xcodegen generate       # builds ReadbackHealth.xcodeproj from project.yml
open ReadbackHealth.xcodeproj
```

The `.xcodeproj` is **gitignored** because XcodeGen regenerates it deterministically
from `project.yml`. After pulling new code, just re-run `xcodegen generate`.

If anything looks off in Xcode after a regen, close the project, run
`xcodegen generate`, and re-open.

## Configuration

Build-config-specific values live in `ReadbackHealth/Config/*.xcconfig`. They
substitute into `Info.plist`, and `ReadbackCore/Config/AppConfig.swift` reads
them via `Bundle.main.object(forInfoDictionaryKey:)`.

- `DASHBOARD_API_BASE_URL` — points at the Next.js dashboard. Default for
  Debug is `http://localhost:3000`; override Release to your prod URL.

## Patient auth (v1)

There is no real auth in v1. The UI assumes a single patient id. Real auth
(magic-link from email, or sign-in with email) is deferred — see
`docs/ios_payment.md`.

## Out of scope (v1)

- Real patient auth
- Native Apple Pay via StoreKit (we open the hosted PaySponge checkout instead)
- Mac Catalyst, watchOS, visionOS targets

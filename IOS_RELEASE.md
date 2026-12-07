# iOS Release

## Local web build

```bash
npm run cap:sync:ios
```

This compiles TypeScript, copies the release web files into `www/`, and syncs them into the Capacitor iOS project.

## Open in Xcode

On macOS with Xcode 26 or newer:

```bash
npm run cap:open:ios
```

Then use `ios/App/App.xcodeproj` for signing, Archive, and App Store upload.

## App Store values to confirm

- Bundle ID: `com.airisgames.cosmiiblockpuzzle`
- Display name: `Cosmii ブロックパズル`
- iOS deployment target: `15.0`
- Version: `1`
- Build: `1`
- Orientation: portrait for iPhone, portrait/upside-down portrait for iPad; iPad is full-screen only

## Before uploading

- Set the Apple Developer Team in Xcode.
- Replace Bundle ID if the final Apple Developer account uses a different identifier.
- Confirm App Store Connect privacy answers for GameAnalytics and any collected gameplay analytics.
- Run on a real iPhone once to confirm audio unlock, GameAnalytics initialization, and safe-area layout.

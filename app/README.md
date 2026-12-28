# Thin Ice Fisheree for iPhone

A Capacitor 8 shell around the same page the web serves. `wwwroot/index.html` stays the only copy of the game; `tools/build-www.mjs` turns it into `www/` (not committed) with local fonts, edge-to-edge screen and the server address. It stops if the page changed in a way it does not know, or still loads anything from the network.

| | |
| -- | -- |
| Needs | Mac, Xcode 27 with an iOS simulator, Node 22 or later |
| Target | `App`, iPhone, iOS 15 or later |
| Bundle ID | `com.thinicefisheree.app`, a working name. John confirms it before the first upload; it cannot change after that |
| Life cycle | UIScene, required by the iOS 27 SDK |

## Build and check in a simulator

```
cd app
npm ci
node tools/check-sim.mjs            # solo build, cold start, pictures
node tools/check-sim.mjs staging    # also online, against a throwaway server on this Mac
```

Results: `check/report.md` and the pictures beside it. The script uses its own simulator, "Thin Ice Check", and erases it first. The `staging` run keeps its players in a temporary folder and deletes it.

To open it in Xcode: `npm run sync`, then `ios/App/App.xcodeproj`.

## Rules

- There is no default server. `THIN_ICE_SERVER` must be given, so a test build cannot reach the live game by accident.
- The script hook in `GameViewController.swift` exists in Debug builds only.
- Not done yet: career key in the Keychain, share sheet, haptics, background handling, device signing.

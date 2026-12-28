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

Results: `check/report.md` and the pictures beside it. Every run makes a new simulator, touches only that one, and deletes it at the end. Pictures are skipped if a career key could be on screen. The `staging` run keeps its players in a temporary folder and deletes it.

To open it in Xcode: `npm run sync`, then `ios/App/App.xcodeproj`.

## The career key

It is kept in the iPhone's Keychain (`CareerVault.swift`) and nowhere else in the app; the web version still uses the browser's storage. The names in that file must never change.

| Situation | What happens |
| -- | -- |
| Keychain empty, first start | One new career, played only after the key was saved and read back |
| Key left in page storage by an early test build | Moved to the Keychain; the old copy goes only after that worked |
| Keychain cannot be read or written | Online play waits and says so. Nothing is created or replaced. Trying again is enough |
| A save could not be confirmed | No career stays open until the Keychain was read again; then the one really saved opens |
| Key gone or damaged on a phone that had a career | Asks for the career key. A new career only when the player presses Start a new career |
| Another key entered | Checked with the server, then asks once more if the career here has been played |
| Name and colour on the phone belong to another career | The career's own name and colour are fetched before the first join, except what the player changed since |
| App deleted and installed again | iOS normally keeps Keychain items, so the career returns |

Tests: `node tests/career-vault.cjs` with a stand-in Keychain, `tools/check-sim.mjs staging` with the real one.

## Away and back

- Without a server at the start, solo opens and the title keeps looking every five seconds, one request at a time. Online play opens by itself. A build without an address stays offline.
- In the background nothing is requested. After more than four seconds away, a round reconnects at once on a new line; a landing still waiting for its answer is sent again and counted once. A landing that never reached the server before the round closed is lost.
- `PhoneKit.swift` holds the share sheet, the clipboard and the touch feedback for a bite, a landing, cracking ice and a lost fish.

Tests: `node tests/resume.cjs`, and `tools/check-sim.mjs staging` for a real trip to the background.

## Rules

- There is no default server. `THIN_ICE_SERVER` must be given, so a test build cannot reach the live game by accident.
- The script hook in `GameViewController.swift` exists in Debug builds only.
- Capacitor logging is off, because it would print the career key.
- Not done yet: device signing and an upload build.

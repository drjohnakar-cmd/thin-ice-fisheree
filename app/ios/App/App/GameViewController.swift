import UIKit
import WebKit
import Capacitor

/// The one screen of the app: the bundled game page, edge to edge.
class GameViewController: CAPBridgeViewController {
    /// The thumb controls sit right above the home bar, so the first swipe there belongs to the game.
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .bottom }

    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(CareerVault())
        bridge?.registerPluginInstance(PhoneKit())
    }

    #if DEBUG
    /// Test builds only: tools/check-sim.sh passes a script to run once the page is ready and reads the answer from Documents/check.json.
    private var checked = false

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !checked, let script = ProcessInfo.processInfo.environment["THIN_ICE_CHECK"] else { return }
        checked = true
        run(script, triesLeft: 40)
    }

    private func run(_ script: String, triesLeft: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            guard let self = self, let web = self.webView else { return }
            web.evaluateJavaScript("!!window.game && document.readyState === 'complete'") { ready, _ in
                guard ready as? Bool == true else {
                    if triesLeft > 0 { self.run(script, triesLeft: triesLeft - 1) } else { self.write(["error": "the page never became ready"]) }
                    return
                }
                web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
                    switch result {
                    case .success(let value): self.write(value as? [String: Any] ?? ["error": "no answer from the page"])
                    case .failure(let error): self.write(["error": (error as NSError).userInfo.description])
                    }
                }
            }
        }
    }

    private func write(_ answer: [String: Any]) {
        guard let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first,
              let data = try? JSONSerialization.data(withJSONObject: answer, options: [.prettyPrinted, .sortedKeys]) else { return }
        try? data.write(to: folder.appendingPathComponent("check.json"), options: .atomic)
    }
    #endif
}

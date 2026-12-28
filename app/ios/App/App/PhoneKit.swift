import UIKit
import Capacitor

/// The few things the page asks of the phone itself: the share sheet, the clipboard and a tap you can feel.
@objc(PhoneKit)
class PhoneKit: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "PhoneKit"
    let jsName = "PhoneKit"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "share", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "copy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "buzz", returnType: CAPPluginReturnPromise)
    ]

    /// Opens the share sheet with the catch card, the words and the link. Answers when it closes: done is false after Cancel.
    @objc func share(_ call: CAPPluginCall) {
        var things: [Any] = []
        if let data = call.getString("image").flatMap({ Data(base64Encoded: $0) }), let image = UIImage(data: data) { things.append(image) }
        if let text = call.getString("text"), !text.isEmpty { things.append(text) }
        if let link = call.getString("url").flatMap({ URL(string: $0) }), link.scheme == "https" { things.append(link) }
        guard !things.isEmpty else { return call.reject("Nothing to share") }
        DispatchQueue.main.async { [weak self] in
            guard let screen = self?.bridge?.viewController, screen.presentedViewController == nil else { return call.reject("The share sheet cannot open now") }
            let sheet = UIActivityViewController(activityItems: things, applicationActivities: nil)
            sheet.completionWithItemsHandler = { _, done, _, _ in call.resolve(["done": done]) }
            sheet.popoverPresentationController?.sourceView = screen.view
            sheet.popoverPresentationController?.sourceRect = CGRect(x: screen.view.bounds.midX, y: screen.view.bounds.maxY - 60, width: 1, height: 1)
            screen.present(sheet, animated: true)
        }
    }

    @objc func copy(_ call: CAPPluginCall) {
        guard let text = call.getString("text"), !text.isEmpty else { return call.reject("Nothing to copy") }
        DispatchQueue.main.async {
            UIPasteboard.general.string = text
            call.resolve()
        }
    }

    /// bite, land, crack or snap. iOS leaves it out where vibration is off or missing.
    @objc func buzz(_ call: CAPPluginCall) {
        let kind = call.getString("kind") ?? ""
        DispatchQueue.main.async {
            switch kind {
            case "bite": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
            case "land": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "snap": UINotificationFeedbackGenerator().notificationOccurred(.error)
            case "crack": UIImpactFeedbackGenerator(style: .rigid).impactOccurred(intensity: 0.7)
            default: break
            }
            call.resolve()
        }
    }
}

import Foundation
import Security
import Capacitor

/// Keeps the career key in the Keychain. The page decides what an answer means; this class only reports what the Keychain said and never
/// makes up or logs a key, and deletes one only when the page names that very key.
///   read  -> found (with key), empty, or a rejected call when the Keychain cannot be used right now
///   store -> stored, only after reading the same key back. The old key is overwritten in one step, never deleted first.
///            Rejected with "unwritten" when the Keychain refused the write, so the old key is still there, and with "uncertain" when it took
///            the write but the check afterwards failed.
///   remove -> removed, only when the saved key is the one named and is gone afterwards; empty when none was there; other when a different
///            key is saved, which stays. Rejected when the Keychain cannot be used right now. For careers the server has deleted.
@objc(CareerVault)
class CareerVault: CAPInstancePlugin, CAPBridgedPlugin {
    let identifier = "CareerVault"
    let jsName = "CareerVault"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "read", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "store", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise)
    ]

    private enum Answer { case found(String), empty, failed(OSStatus) }

    /// The names must never change: they are how a new version of the app finds the career an older one saved.
    private let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "thin-ice-fisheree.career",
        kSecAttrAccount as String: "career-key"
    ]

    @objc func read(_ call: CAPPluginCall) {
        switch look() {
        case .found(let key): call.resolve(["state": "found", "key": key])
        case .empty: call.resolve(["state": "empty"])
        case .failed(let status): call.reject("Keychain unavailable", String(status))
        }
    }

    @objc func store(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), key.count == 20, let data = key.data(using: .utf8) else { return call.reject("Not a career key", "unwritten") }
        #if DEBUG
        if pretend("store") { return call.reject("Keychain unavailable", "unwritten") }
        #endif
        // Readable once the phone was unlocked after a restart, and included in encrypted backups, so a career can follow its owner to a new phone.
        let value: [String: Any] = [kSecValueData as String: data, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlock]
        var status = SecItemUpdate(item as CFDictionary, value as CFDictionary)
        if status == errSecItemNotFound { status = SecItemAdd(item.merging(value) { $1 } as CFDictionary, nil) }
        guard status == errSecSuccess else { return call.reject("Keychain refused the write: \(status)", "unwritten") }
        #if DEBUG
        written = true
        #endif
        if case .found(let saved) = look(), saved == key { return call.resolve(["state": "stored"]) }
        call.reject("The saved key could not be checked", "uncertain")
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let key = call.getString("key"), key.count == 20 else { return call.reject("Not a career key", "unwritten") }
        #if DEBUG
        if pretend("remove") { return call.reject("Keychain unavailable", "unwritten") }
        #endif
        switch look() {
        case .empty: return call.resolve(["state": "empty"])
        case .failed(let status): return call.reject("Keychain unavailable", String(status))
        case .found(let saved): if saved != key { return call.resolve(["state": "other"]) }
        }
        let status = SecItemDelete(item as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { return call.reject("Keychain refused: \(status)", "unwritten") }
        if case .empty = look() { return call.resolve(["state": "removed"]) }
        call.reject("The removal could not be checked", "uncertain")
    }

    private func look() -> Answer {
        #if DEBUG
        if pretend("read") || (pretend("verify") && written) { return .failed(errSecInteractionNotAllowed) }
        #endif
        var found: CFTypeRef?
        let status = SecItemCopyMatching(item.merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]) { $1 } as CFDictionary, &found)
        if status == errSecItemNotFound { return .empty }
        guard status == errSecSuccess, let data = found as? Data else { return .failed(status) }
        return .found(String(data: data, encoding: .utf8) ?? "")
    }

    #if DEBUG
    /// Test builds only: THIN_ICE_VAULT_FAIL=read, store or remove makes that step fail, as on a phone that has not been unlocked yet;
    /// verify lets a write through and fails every read after it, until the app starts again without it.
    private var written = false
    private func pretend(_ step: String) -> Bool { ProcessInfo.processInfo.environment["THIN_ICE_VAULT_FAIL"] == step }
    #endif
}

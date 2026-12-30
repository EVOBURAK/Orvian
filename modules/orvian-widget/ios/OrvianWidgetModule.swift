import ExpoModulesCore
import Security
import WidgetKit

/*
 * ANA EKRAN WIDGET KÖPRÜSÜ (30 Aralık 2026).
 *
 * Özet, uygulama ile widget uzantısının ortak anahtarlık grubunda durur (<ekip>.dev.evocorp.orvian.widget). Uygulama grubu
 * (App Group) yerine bu yol seçildi: App Group, imza profillerinin Apple hesabında yeniden üretilmesini ister; anahtarlık
 * grubu her profilde zaten vardır. Yazılan küçük bir JSON'dur (gezi adı ve tarihi, günün yeri, gezilen iller); yalnız bu
 * telefonda kalır, yedeğe ve başka cihaza gitmez (ThisDeviceOnly).
 */
private enum SharedKeychain {
  static let service = "dev.evocorp.orvian.widget"
  static let account = "snapshot"

  /// Ekip öneki ("ABCDE12345."). Derlemeyi kim imzalarsa imzalasın doğru olsun diye çalışırken anahtarlıktan okunur.
  static let teamPrefix: String? = {
    let probe: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "dev.evocorp.orvian.widget.probe",
      kSecAttrAccount as String: "probe",
    ]
    var question = probe
    question[kSecReturnAttributes as String] = true
    question[kSecMatchLimit as String] = kSecMatchLimitOne
    var found: CFTypeRef?
    var status = SecItemCopyMatching(question as CFDictionary, &found)
    if status == errSecItemNotFound {
      var item = probe
      item[kSecValueData as String] = Data([1])
      item[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
      item[kSecReturnAttributes as String] = true
      status = SecItemAdd(item as CFDictionary, &found)
    }
    guard status == errSecSuccess, let attributes = found as? [String: Any],
      let group = attributes[kSecAttrAccessGroup as String] as? String,
      let dot = group.firstIndex(of: ".")
    else { return nil }
    return String(group[...dot])
  }()

  static func write(_ json: String) -> Bool {
    guard let teamPrefix else { return false }
    let key: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
      kSecAttrAccessGroup as String: teamPrefix + service,
    ]
    let value: [String: Any] = [
      kSecValueData as String: Data(json.utf8),
      // Telefon kilitliyken de widget tazelenebilsin.
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    let status = SecItemUpdate(key as CFDictionary, value as CFDictionary)
    if status == errSecItemNotFound {
      return SecItemAdd(key.merging(value) { _, new in new } as CFDictionary, nil) == errSecSuccess
    }
    return status == errSecSuccess
  }
}

public class OrvianWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("OrvianWidget")

    /// iPhone'da widget'ı yalnız kullanıcı ana ekrandan ekleyebilir.
    Constant("canPin") { false }

    AsyncFunction("update") { (json: String) -> Bool in
      let saved = SharedKeychain.write(json)
      if saved { WidgetCenter.shared.reloadAllTimelines() }
      return saved
    }

    AsyncFunction("pin") { (_: String) -> Bool in false }
  }
}

/**
 * Dinamik Ada + kilit ekranı navigasyon görünümü ve ana ekran widget'ları (WidgetKit uzantısı, @bacons/apple-targets ile üretilir).
 * `npx expo prebuild` / EAS Build bu klasörden Xcode'da ayrı bir hedef kurar. Ayrıntı: OKU.md
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = () => ({
  type: 'widget',
  name: 'VeyoraNavigasyon',
  displayName: 'Orvian Navigasyon',
  deploymentTarget: '16.4',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
  colors: {
    // Uygulamadaki manevra kartının mavisi (NAV_BLUE) ve Orvian moru.
    $accent: '#2D6BFF',
    NavBlue: '#2D6BFF',
    VeyoraPurple: '#522AA2',
  },
  // Uygulamanın yazdığı özeti okuduğu ortak anahtarlık grubu (modules/orvian-widget; uygulama tarafı app.json).
  entitlements: { 'keychain-access-groups': ['$(AppIdentifierPrefix)dev.evocorp.orvian.widget'] },
});

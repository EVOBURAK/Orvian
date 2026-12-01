/**
 * Dinamik Ada + kilit ekranı navigasyon görünümü (WidgetKit uzantısı, @bacons/apple-targets ile üretilir).
 * `npx expo prebuild` / EAS Build bu klasörden Xcode'da ayrı bir hedef kurar. Ayrıntı: OKU.md
 * @type {import('@bacons/apple-targets/app.plugin').ConfigFunction}
 */
module.exports = () => ({
  type: 'widget',
  name: 'VeyoraNavigasyon',
  displayName: 'Veyora Navigasyon',
  deploymentTarget: '16.4',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
  colors: {
    // Uygulamadaki manevra kartının mavisi (NAV_BLUE) ve Veyora moru.
    $accent: '#2D6BFF',
    NavBlue: '#2D6BFF',
    VeyoraPurple: '#522AA2',
  },
});

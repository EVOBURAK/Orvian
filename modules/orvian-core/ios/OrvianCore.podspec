Pod::Spec.new do |s|
  s.name           = 'OrvianCore'
  s.version        = '0.1.0'
  s.summary        = 'Orvian Rust çekirdeği (harita ve rota hesapları)'
  s.description    = 'core/orvian-core Rust kütüphanesinin Expo modülü köprüsü.'
  s.author         = 'Evo Corp'
  s.homepage       = 'https://evocorp.dev'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Rust çekirdeği hazır derlenmiş (yalnız cihaz: aarch64-apple-ios). Üretmek: node scripts/build-core.mjs --ios
  s.vendored_libraries = 'lib/liborvian_core.a'
  s.source_files = '*.{h,swift}'
  s.public_header_files = 'orvian_core.h'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

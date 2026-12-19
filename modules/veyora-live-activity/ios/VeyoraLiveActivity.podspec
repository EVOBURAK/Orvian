Pod::Spec.new do |s|
  s.name           = 'VeyoraLiveActivity'
  s.version        = '1.0.0'
  s.summary        = 'Veyora navigasyonu için Live Activity (Dinamik Ada, kilit ekranı) köprüsü'
  s.description    = 'ActivityKit ile navigasyon etkinliğini başlatır, günceller ve bitirir.'
  s.author         = 'Veyora'
  s.homepage       = 'https://veyora.app'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'ActivityKit', 'CoreLocation', 'UIKit', 'CarPlay', 'MapKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '**/*.{h,m,swift}'
end

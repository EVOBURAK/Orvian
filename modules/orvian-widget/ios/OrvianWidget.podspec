Pod::Spec.new do |s|
  s.name           = 'OrvianWidget'
  s.version        = '1.0.0'
  s.summary        = 'Orvian ana ekran widget köprüsü'
  s.description    = 'Uygulamanın hazırladığı küçük özeti widget uzantısına verir ve widget\'ları tazeler.'
  s.author         = 'Evo Corp'
  s.homepage       = 'https://evocorp.dev'
  s.license        = { :type => 'Proprietary' }
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WidgetKit', 'Security'
  s.source_files = '**/*.{h,m,swift}'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

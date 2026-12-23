Pod::Spec.new do |s|
  s.name           = 'ExpoAppOrigin'
  s.version        = '1.0.0'
  s.summary        = "Serves the app's pages, the thumbnails and the open book from origins that the app owns"
  s.license        = 'MIT'
  s.author         = 'SIL Global'
  s.homepage       = 'https://github.com/BloomBooks/BloomReader-Lite'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # Reads the books' zips (Zip/BookZip.swift). Choose a version that is at least 7 days old, and change it in Package.swift
  # too: the age rule in pnpm-workspace.yaml does not cover pods.
  s.dependency 'ZIPFoundation', '0.9.21'

  # Not Package.swift and Tests, with which `swift test` runs the tests of Rules and Zip without Xcode.
  s.source_files = 'AppOrigin*.swift', 'Rules/*.swift', 'Zip/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end

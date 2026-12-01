Pod::Spec.new do |s|
  s.name = 'TravelNative'
  s.version = '1.0.0'
  s.summary = 'Pouchy widget and verified StoreKit integration'
  s.description = s.summary
  s.license = { :type => 'Proprietary' }
  s.author = 'Pouchy'
  s.homepage = 'https://github.com/jingoscar/project-fx'
  s.platforms = { :ios => '17.0' }
  s.source = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'AVFoundation', 'UIKit', 'SceneKit'
  s.resource_bundles = { 'TravelGlobe' => ['GlobeGeometry.json'] }
  s.swift_version = '5.9'
  s.source_files = '**/*.swift'
end

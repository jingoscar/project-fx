require 'xcodeproj'
require 'fileutils'

root = File.expand_path('..', __dir__)
project_path = Dir[File.join(root, 'ios', '*.xcodeproj')].first
abort 'Generate ios/ with expo prebuild first.' unless project_path
project = Xcodeproj::Project.open(project_path)
app = project.targets.find { |target| target.product_type == 'com.apple.product-type.application' }
abort 'App target not found.' unless app
name = 'PouchyWidget'
bundle = app.build_configurations.first.build_settings['PRODUCT_BUNDLE_IDENTIFIER']
group_id = "group.#{bundle}"
directory = File.join(root, 'ios', name)
FileUtils.mkdir_p(directory)
FileUtils.cp(File.join(root, 'native-widget', "#{name}.swift"), directory)
fonts = Dir[File.join(root, 'assets', 'fonts', '*.ttf')]
fonts.each { |font| FileUtils.cp(font, directory) }
# The same flat circle flags the app uses, named by the codes the widget snapshot sends (country codes plus "eu").
flags_dir = File.join(directory, 'Flags')
FileUtils.mkdir_p(flags_dir)
Dir[File.join(root, 'node_modules', 'react-native-circle-flags', 'src', 'country', '*-flag')].each do |source|
  flag = File.basename(source, '-flag')
  next unless flag.match?(/\A[a-z]{2}\z/) || flag == 'european_union'
  FileUtils.cp(File.join(source, "#{flag}@3x.webp"), File.join(flags_dir, "flag-#{flag == 'european_union' ? 'eu' : flag}.webp"))
end
Xcodeproj::Plist.write_to_path({
  'CFBundleDisplayName' => 'Pouchy', 'CFBundleIdentifier' => '$(PRODUCT_BUNDLE_IDENTIFIER)',
  'CFBundleExecutable' => '$(EXECUTABLE_NAME)', 'CFBundleName' => '$(PRODUCT_NAME)',
  'CFBundlePackageType' => 'XPC!', 'CFBundleShortVersionString' => '1.0.0', 'CFBundleVersion' => '1',
  'PouchyAppGroup' => group_id, 'UIAppFonts' => fonts.map { |font| File.basename(font) },
  'NSExtension' => { 'NSExtensionPointIdentifier' => 'com.apple.widgetkit-extension' }
}, File.join(directory, 'Info.plist'))
Xcodeproj::Plist.write_to_path({ 'com.apple.security.application-groups' => [group_id] }, File.join(directory, "#{name}.entitlements"))
widget = project.targets.find { |target| target.name == name } || project.new_target(:app_extension, name, :ios, '17.0')
group = project.main_group.find_subpath(name, true)
group.set_source_tree('<group>')
group.set_path(name)
def add_file(group, phase, path)
  ref = group.files.find { |file| file.path == path } || group.new_file(path)
  phase.add_file_reference(ref, true)
end
add_file(group, widget.source_build_phase, "#{name}.swift")
fonts.each { |font| add_file(group, widget.resources_build_phase, File.basename(font)) }
flags_ref = group.files.find { |file| file.path == 'Flags' } || group.new_reference('Flags')
flags_ref.last_known_file_type = 'folder'
widget.resources_build_phase.add_file_reference(flags_ref, true)
widget.add_system_frameworks(['WidgetKit', 'SwiftUI'])
widget.build_configurations.each do |config|
  config.build_settings.merge!({
    'PRODUCT_BUNDLE_IDENTIFIER' => "#{bundle}.widget", 'INFOPLIST_FILE' => "#{name}/Info.plist",
    'PRODUCT_NAME' => name, 'SWIFT_OPTIMIZATION_LEVEL' => '-Onone',
    'CODE_SIGN_ENTITLEMENTS' => "#{name}/#{name}.entitlements", 'SWIFT_VERSION' => '5.0',
    'IPHONEOS_DEPLOYMENT_TARGET' => '17.0', 'TARGETED_DEVICE_FAMILY' => '1',
    'APPLICATION_EXTENSION_API_ONLY' => 'YES', 'SKIP_INSTALL' => 'YES',
    'GENERATE_INFOPLIST_FILE' => 'NO', 'MARKETING_VERSION' => '1.0.0', 'CURRENT_PROJECT_VERSION' => '1'
  })
end
app.add_dependency(widget) unless app.dependencies.any? { |dependency| dependency.target == widget }
embed = app.copy_files_build_phases.find { |phase| phase.name == 'Embed App Extensions' } || app.new_copy_files_build_phase('Embed App Extensions')
embed.dst_subfolder_spec = '13'
embed.add_file_reference(widget.product_reference, true)
app.build_configurations.each { |config| config.build_settings.merge!('IPHONEOS_DEPLOYMENT_TARGET' => '17.0', 'MARKETING_VERSION' => '1.0.0') }
FileUtils.cp(File.join(root, 'native-app', 'LogExpenseIntent.swift'), File.join(root, 'ios', app.name))
add_file(project.main_group.find_subpath(app.name, true), app.source_build_phase, "#{app.name}/LogExpenseIntent.swift")
test_name = 'PouchyUITests'
test_target = project.targets.find { |target| target.name == test_name } || project.new_target(:ui_test_bundle, test_name, :ios, '17.0')
test_group = project.main_group.find_subpath(test_name, true)
test_group.set_source_tree('<group>')
test_group.set_path(test_name)
add_file(test_group, test_target.source_build_phase, "#{test_name}.swift")
test_target.build_configurations.each do |config|
  config.build_settings.merge!({
    'PRODUCT_BUNDLE_IDENTIFIER' => "#{bundle}.uitests", 'PRODUCT_NAME' => test_name,
    'TEST_TARGET_NAME' => app.name, 'GENERATE_INFOPLIST_FILE' => 'YES',
    'SWIFT_VERSION' => '5.0', 'IPHONEOS_DEPLOYMENT_TARGET' => '17.0',
    'TARGETED_DEVICE_FAMILY' => '1', 'SWIFT_OPTIMIZATION_LEVEL' => '-Onone'
  })
end
test_target.add_dependency(app) unless test_target.dependencies.any? { |dependency| dependency.target == app }
project.save
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(app)
scheme.set_launch_target(app)
scheme.add_test_target(test_target)
scheme.save_as(project_path, 'PouchyChecks', true)
puts "Wired #{name} into #{app.name} (#{bundle})."

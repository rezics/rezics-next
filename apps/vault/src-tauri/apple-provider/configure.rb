# Generate the provider target beside Tauri's generated iOS app, or as a
# standalone macOS project for insertion into the assembled desktop bundle.
require 'xcodeproj'
require 'fileutils'

platform = ARGV.fetch(0)
abort 'Choose ios or macos' unless %w[ios macos].include?(platform)
team = ENV.fetch('APPLE_DEVELOPMENT_TEAM')
abort 'Invalid signing team' unless team.match?(/\A[A-Z0-9]{10}\z/)
ios = platform == 'ios'
root = File.expand_path('..', __dir__)
dir = File.join(root, 'gen', ios ? 'apple' : 'macos')
FileUtils.mkdir_p(dir)
name = 'VaultProvider'
group = ENV.fetch('VAULT_PROVIDER_GROUP', 'group.app.rezics.vault')
abort 'Invalid app group' unless group.match?(/\A[A-Za-z0-9.-]+\z/)
identity = 'app.rezics.vault'
access = ios ? '$(AppIdentifierPrefix)' + identity : "#{team}.#{identity}"
rights = {
  'com.apple.developer.authentication-services.autofill-credential-provider' => true,
  'com.apple.security.application-groups' => [group],
  'keychain-access-groups' => [access]
}
plist = Xcodeproj::Plist
plist.write_to_path(rights, File.join(dir, 'VaultHost.entitlements'))
plist.write_to_path(ios ? rights : rights.merge('com.apple.security.app-sandbox' => true),
                    File.join(dir, 'VaultProvider.entitlements'))
if ios
  project = Xcodeproj::Project.open(Dir[File.join(dir, '*.xcodeproj')].fetch(0))
  host = project.targets.find { |target| target.product_type == 'com.apple.product-type.application' }
  abort 'Missing generated iOS application' unless host
  abort 'Regenerate the project before configuring the provider again' if project.targets.any? { |t| t.name == name }
  host.build_configurations.each do |config|
    settings = config.build_settings
    settings['DEVELOPMENT_TEAM'] = team
    settings['CODE_SIGN_ENTITLEMENTS'] = 'VaultHost.entitlements'
    path = settings.fetch('INFOPLIST_FILE').gsub('$(SRCROOT)', dir).gsub('${SRCROOT}', dir)
    path = File.expand_path(path, dir)
    plist.write_to_path(plist.read_from_path(path).merge('VaultProviderGroup' => group), path)
  end
else
  project = Xcodeproj::Project.new(File.join(dir, 'VaultProvider.xcodeproj'))
end

target = project.new_target(:app_extension, name, ios ? :ios : :osx, ios ? '18.0' : '15.0')
if ios
  host.add_dependency(target)
  embed = host.new_copy_files_build_phase('Embed Vault provider')
  embed.dst_subfolder_spec = '13'
  embed.add_file_reference(target.product_reference)
end
capabilities = { 'ProvidesPasskeys' => true }
capabilities['SupportsSavePasswordCredentials'] = true if ios
plist.write_to_path({
  'CFBundleName' => name, 'CFBundleDisplayName' => 'REZICS Vault',
  'CFBundlePackageType' => 'XPC!', 'CFBundleIdentifier' => '$(PRODUCT_BUNDLE_IDENTIFIER)',
  'CFBundleExecutable' => '$(EXECUTABLE_NAME)', 'CFBundleVersion' => '$(CURRENT_PROJECT_VERSION)',
  'CFBundleShortVersionString' => '$(MARKETING_VERSION)', 'VaultProviderGroup' => group,
  'NSFaceIDUsageDescription' => 'Verify your identity to use a Vault credential.',
  'NSExtension' => {
    'NSExtensionPointIdentifier' => 'com.apple.authentication-services-credential-provider-ui',
    'NSExtensionPrincipalClass' => '$(PRODUCT_MODULE_NAME).ProviderController',
    'NSExtensionAttributes' => { 'ASCredentialProviderExtensionCapabilities' => capabilities }
  }
}, File.join(dir, 'Provider.plist'))

target.build_configurations.each do |config|
  config.build_settings.merge!({
    'DEVELOPMENT_TEAM' => team, 'CODE_SIGN_STYLE' => 'Automatic',
    'PRODUCT_BUNDLE_IDENTIFIER' => identity + '.provider',
    'CODE_SIGN_ENTITLEMENTS' => 'VaultProvider.entitlements', 'INFOPLIST_FILE' => 'Provider.plist',
    'SWIFT_OBJC_BRIDGING_HEADER' => '$(SRCROOT)/../../apple-provider/VaultProvider.h',
    'APPLICATION_EXTENSION_API_ONLY' => 'YES', 'SKIP_INSTALL' => 'YES',
    'CURRENT_PROJECT_VERSION' => ENV.fetch('VAULT_BUILD_NUMBER', '1'),
    'MARKETING_VERSION' => ENV.fetch('VAULT_VERSION', '0.1.0'), 'SWIFT_VERSION' => '5.0',
    'OTHER_LDFLAGS' => ['$(inherited)', '$(DERIVED_FILE_DIR)/libvault_provider.a', '-liconv'],
    'ENABLE_USER_SCRIPT_SANDBOXING' => 'NO'
  })
end
source = project.main_group.new_file('../../apple-provider/ProviderController.swift')
target.source_build_phase.add_file_reference(source)
%w[provider.html provider.js provider.css].each do |file|
  target.resources_build_phase.add_file_reference(project.main_group.new_file("../../../dist-provider/#{file}"))
end
build = target.new_shell_script_build_phase('Build Vault provider core')
build.shell_script = 'sh "$SRCROOT/../../apple-provider/core.sh"'
build.output_paths = ['$(DERIVED_FILE_DIR)/libvault_provider.a']
build.always_out_of_date = '1'
target.build_phases.move(build, 0)
project.save

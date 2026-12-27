Pod::Spec.new do |s|
  s.name           = 'MailboxWidget'
  s.version        = '1.0.0'
  s.summary        = 'Hands the state of the mailbox to the widget on the home screen'
  s.license        = 'UNLICENSED'
  s.author         = 'The Note'
  s.homepage       = 'https://example.com'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # The drawing is in ../ios-widget and belongs to a program of its own, see plugins/mailbox-widget.js.
  s.source_files = '*.swift'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end

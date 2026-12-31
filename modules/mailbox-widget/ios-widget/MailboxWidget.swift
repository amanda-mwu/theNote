import SwiftUI
import WidgetKit

struct MailboxEntry: TimelineEntry {
  let date: Date
  let record: MailboxRecord
}

/// Draws what lies in the folder shared with the app, and about every four hours asks the server before (MailboxLook.swift). iOS decides when it
/// really gives the widget its turn.
struct MailboxProvider: TimelineProvider {
  /// One for all sizes, so that they share a look.
  private static let looker: MailboxLooker = {
    let info = Bundle.main.infoDictionary ?? [:]
    var call: MailboxLooker.Call?
    if let server = MailboxServer(info: info) { call = { key, done in MailboxCall.ask(server.request(key), done: done) } }
    return MailboxLooker(
      files: MailboxFolder.shared(), keys: MailboxKeychain(group: info["MailboxAppGroup"] as? String),
      times: MailboxTimes(minutes: info["MailboxLookMinutes"]), mayAsk: { !ProcessInfo.processInfo.isLowPowerModeEnabled }, call: call)
  }()

  // Before the first drawing, and in the list of widgets: never what is really in the mailbox.
  func placeholder(in context: Context) -> MailboxEntry { MailboxEntry(date: Date(), record: .closed) }

  // Never asks.
  func getSnapshot(in context: Context, completion: @escaping (MailboxEntry) -> Void) {
    completion(MailboxEntry(date: Date(), record: context.isPreview ? .closed : Self.looker.current()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<MailboxEntry>) -> Void) {
    Self.looker.draw { drawing in
      completion(Timeline(entries: [MailboxEntry(date: Date(), record: drawing.record)], policy: drawing.next.map { .after($0) } ?? .never))
    }
  }
}

struct MailboxEntryView: View {
  @Environment(\.widgetFamily) private var family
  let record: MailboxRecord

  var body: some View { MailboxView(record: record, wide: family == .systemMedium) }
}

@main
struct MailboxWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "mailbox", provider: MailboxProvider()) { entry in
      MailboxEntryView(record: entry.record)
    }
    .configurationDisplayName("Mailbox")
    .description("Shows when something unopened waits for you.")
    .supportedFamilies([.systemSmall, .systemMedium])
    .contentMarginsDisabled()
    .forTheHomeScreen()
  }
}

extension WidgetConfiguration {
  /// Not offered where other people look: on the locked phone, on a stand, in a car, on the screen of a Mac.
  func forTheHomeScreen() -> some WidgetConfiguration {
    if #available(iOS 26.0, *) {
      return disfavoredLocations([.lockScreen, .standBy, .iPhoneWidgetsOnMac, .carPlay], for: [.systemSmall, .systemMedium])
    }
    if #available(iOS 17.0, *) {
      return disfavoredLocations([.lockScreen, .standBy, .iPhoneWidgetsOnMac], for: [.systemSmall, .systemMedium])
    }
    return self
  }
}

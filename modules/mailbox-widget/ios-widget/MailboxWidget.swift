import SwiftUI
import WidgetKit

struct MailboxEntry: TimelineEntry {
  let date: Date
  let record: MailboxRecord
}

/// One drawing that stays until the app asks for a new one. Nothing is fetched, and no time is planned.
struct MailboxProvider: TimelineProvider {
  // Before the first drawing, and in the list of widgets: never what is really in the mailbox.
  func placeholder(in context: Context) -> MailboxEntry { MailboxEntry(date: Date(), record: .closed) }

  func getSnapshot(in context: Context, completion: @escaping (MailboxEntry) -> Void) {
    completion(MailboxEntry(date: Date(), record: context.isPreview ? .closed : .current()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<MailboxEntry>) -> Void) {
    completion(Timeline(entries: [MailboxEntry(date: Date(), record: .current())], policy: .never))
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

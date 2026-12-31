import ExpoModulesCore
import WidgetKit

/// See docs/WIDGET.md. `show`, `clear` and `allowLooks` return when it is done, and never wait for a drawing. An error reaches the app, which
/// tries again with the next change.
public final class MailboxWidgetModule: Module {
  private let desk = MailboxDesk(store: MailboxStore(), chest: MailboxKeyring())
  /// The first record of a start is always drawn: the last start may have ended between writing and drawing.
  private var drawn = false

  public func definition() -> ModuleDefinition {
    Name("MailboxWidget")

    Function("show") { (record: String, ask: Bool?) in
      let changed = try self.desk.store.show(record, ask: ask ?? false)
      if changed || !self.drawn { WidgetCenter.shared.reloadAllTimelines() }
      self.drawn = true
    }

    Function("clear") {
      defer { WidgetCenter.shared.reloadAllTimelines() }
      try self.desk.clear()
    }

    // What is there now: a mailbox on the home screen, the key of which sign-in, which record, and whether the widget may ask.
    AsyncFunction("lookState") { (promise: Promise) in
      WidgetCenter.shared.getCurrentConfigurations { result in
        do {
          let held = try self.desk.chest.held(), now = self.desk.store.now()
          let widgets = (try? result.get()) ?? []
          var state: [String: Any] = ["onHomeScreen": widgets.contains { $0.kind == "mailbox" }, "ask": now.ask]
          // What is missing stays out.
          state["session"] = held?.session
          state["key"] = held?.key
          state["record"] = now.record
          promise.resolve(state)
        } catch { promise.reject(error) }
      }
    }

    // With the first key the widget begins to plan its looks, so it has to be drawn.
    Function("allowLooks") { (key: String, session: String) in
      try self.desk.allow(key: key, session: session)
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}

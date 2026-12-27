import ExpoModulesCore
import WidgetKit

/// See docs/WIDGET.md. Both functions return when the file is written or gone, and never wait for a drawing.
public final class MailboxWidgetModule: Module {
  public func definition() -> ModuleDefinition {
    Name("MailboxWidget")

    // An error reaches the app, which tries again with the next change.
    Function("show") { (record: String) in
      try MailboxStore().show(record)
      WidgetCenter.shared.reloadAllTimelines()
    }

    Function("clear") {
      MailboxStore().clear()
      WidgetCenter.shared.reloadAllTimelines()
    }
  }
}

// Uses the home screen of the simulator as a person does. Only for the run at GitHub, started by tools/widget/home.sh, one test at a time.
// What a failed step had before it is kept in OUT: a picture and the names of everything on the screen.
import XCTest

@MainActor
final class HomeTests: XCTestCase {
  private lazy var home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
  private let environment = ProcessInfo.processInfo.environment
  private lazy var appName = environment["APP_NAME"] ?? "The Note (Preview)"
  private lazy var app = XCUIApplication(bundleIdentifier: environment["APP_ID"] ?? "dev.thenote.app.preview")
  private lazy var out = URL(fileURLWithPath: environment["OUT"] ?? NSTemporaryDirectory(), isDirectory: true)

  struct Stopped: Error {}

  /// Small and medium onto the page with the ordinary icons, then where they lie.
  func testAdd() throws {
    goHome()
    for wide in [false, true] { try add(wide: wide) }
    let done = home.buttons["Done"]
    if done.waitForExistence(timeout: 5) { done.tap() } else { goHome() }
    sleep(3)
    let widgets = placed()
    keep("home-with-widgets")
    guard let small = widgets.min(by: { $0.width < $1.width }), let medium = widgets.max(by: { $0.width < $1.width }), medium.width > small.width * 1.5 else {
      throw stop("not both widgets are on the home screen: \(widgets)")
    }
    let screen = home.frame
    let text = "{\"screen\":[\(screen.width),\(screen.height)],\"small\":[\(list(small))],\"medium\":[\(list(medium))]}\n"
    try Data(text.utf8).write(to: out.appendingPathComponent("frames.json"))
    // What lies below them is only on this page: home.sh knows the page by it.
    let below = max(small.maxY, medium.maxY) + 30
    let rest = list(CGRect(x: 20, y: below, width: screen.width - 40, height: 170))
    try Data("{\"screen\":[\(screen.width),\(screen.height)],\"small\":[\(rest)],\"medium\":[\(rest)]}\n".utf8).write(to: out.appendingPathComponent("page.json"))
  }

  /// When an app ends, iOS shows the page with its icon. The mailboxes are on the first one.
  func testHome() throws {
    goHome()
    let widgets = placed()
    guard widgets.count == 2 else { throw stop("the mailboxes are not on this page: \(widgets)") }
    picture("page")
  }

  /// A screen reader hears the state of the mailbox, and the names of the shortcuts.
  func testSpoken() throws {
    goHome()
    let label = environment["LABEL"] ?? "?"
    keep("home-spoken")
    for wanted in [label, "Notes", "Questions"] where !named("label == %@", wanted).firstMatch.waitForExistence(timeout: 15) { throw stop("nothing says: \(wanted)") }
  }

  /// Taps on the mailboxes and on shortcuts open the closed app. EXPECT names what each of the four pages has to show, with | between them.
  func testTap() throws {
    let frames = try JSONSerialization.jsonObject(with: Data(contentsOf: out.appendingPathComponent("frames.json"))) as? [String: [Double]] ?? [:]
    guard let small = frames["small"], let medium = frames["medium"], small.count == 4, medium.count == 4 else { throw stop("no frames") }
    let expected = environment["EXPECT"].map { $0.split(separator: "|").map(String.init) } ?? []
    let taps: [(String, [Double], CGFloat, CGFloat)] = [
      ("the small mailbox", small, 0.5, 0.5), ("Questions", medium, 0.7, 0.72), ("the mailbox of the medium one", medium, 0.2, 0.5),
      ("Write", medium, 0.893, 0.72),
    ]
    guard expected.count == taps.count else { throw stop("\(expected.count) pages are named for \(taps.count) taps") }
    for (index, (what, frame, across, down)) in taps.enumerated() {
      app.terminate()
      goHome()
      guard ![.runningForeground, .runningBackground, .runningBackgroundSuspended].contains(app.state) else { throw stop("the app is not closed before the tap on \(what)") }
      let place = home.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: frame[0] + frame[2] * across, dy: frame[1] + frame[3] * down))
      place.tap()
      guard app.wait(for: .runningForeground, timeout: 60) else { throw stop("a tap on \(what) did not open the app") }
      let page = app.descendants(matching: .any).matching(NSPredicate(format: "label MATCHES %@", expected[index]))
      guard page.firstMatch.waitForExistence(timeout: 30) else { throw stop("a tap on \(what) did not lead to \(expected[index])", app) }
      if what == "Write" {
        // The pages with tabs have a button of this name at the bottom. Here it is the title, and only this page goes on to the envelopes.
        guard app.buttons["Choose an envelope"].waitForExistence(timeout: 30),
          page.allElementsBoundByIndex.contains(where: { $0.frame.height > 0 && $0.frame.maxY < app.frame.height * 0.3 })
        else { throw stop("a tap on Write did not lead to the page titled Write", app) }
      }
      sleep(2)
      keep("tap-\(index + 1)", app)
    }
    app.terminate()
  }

  /// The home screens on which iOS chooses the colours.
  func testTinted() throws {
    goHome()
    for style in ["Tinted", "Clear", "Default"] {
      try edit(choosing: "Customize")
      let button = named("label BEGINSWITH %@", style).firstMatch
      guard button.waitForExistence(timeout: 15) else { throw stop("no choice \(style)") }
      button.tap()
      sleep(2)
      goHome()
      sleep(4)
      if style != "Default" { picture("home-\(style.lowercased())") }
    }
  }

  // MARK: Steps

  private func goHome() {
    // The first press leaves an app or a menu, the second goes to the first page.
    for _ in 0..<2 {
      XCUIDevice.shared.press(.home)
      sleep(2)
    }
  }

  private func named(_ format: String, _ text: String) -> XCUIElementQuery {
    home.descendants(matching: .any).matching(NSPredicate(format: format, text))
  }

  /// Editing the home screen, then "Add Widget" or "Customize" in the menu at the upper left.
  private func edit(choosing item: String) throws {
    let menu = home.buttons["Edit"]
    if !menu.waitForExistence(timeout: 2) {
      // An empty place, and if something lies there after all, its menu has the same words.
      for (across, down) in [(0.5, 0.80), (0.9, 0.70), (0.15, 0.12)] where !menu.exists {
        home.coordinate(withNormalizedOffset: CGVector(dx: across, dy: down)).press(forDuration: 2.5)
        let editing = home.buttons["Edit Home Screen"]
        if editing.waitForExistence(timeout: 3) { editing.tap() }
        _ = menu.waitForExistence(timeout: 5)
      }
    }
    guard menu.exists else { throw stop("the home screen cannot be edited") }
    menu.tap()
    let choice = home.buttons[item]
    guard choice.waitForExistence(timeout: 10) else { throw stop("no \(item) in the menu") }
    choice.tap()
  }

  private func add(wide: Bool) throws {
    try edit(choosing: "Add Widget")
    let search = home.searchFields.firstMatch
    guard search.waitForExistence(timeout: 30) else { throw stop("the list of widgets has no search") }
    search.tap()
    search.typeText("The Note")
    sleep(3)
    // Not the icon of the app on the page behind the list.
    let found = named("label BEGINSWITH %@", appName).allElementsBoundByIndex.filter { $0.elementType != .icon && $0.isHittable && $0.frame.minY > search.frame.maxY }
    guard let entry = found.first else { throw stop("the list of widgets does not have the app") }
    entry.tap()
    let button = named("label CONTAINS %@", "Add Widget").allElementsBoundByIndex.last { $0.elementType == .button }
    guard let button = button, button.waitForExistence(timeout: 20) else { throw stop("no size can be added") }
    sleep(2)
    if wide {
      // The sizes lie beside each other, with dots below them that say which one is in front.
      let dots = home.pageIndicators.allElementsBoundByIndex.last { $0.isHittable && $0.frame.minY > home.frame.height * 0.5 }
      let before = dots?.value as? String
      for height in [0.45, 0.5, 0.4] {
        let (from, to) = (home.coordinate(withNormalizedOffset: CGVector(dx: 0.8, dy: height)), home.coordinate(withNormalizedOffset: CGVector(dx: 0.15, dy: height)))
        from.press(forDuration: 0.02, thenDragTo: to, withVelocity: .fast, thenHoldForDuration: 0)
        sleep(2)
        if let before, let now = dots?.value as? String, now == before { continue }
        break
      }
      print("The size in front: \(before ?? "?"), then \(dots?.value as? String ?? "?")")
    }
    picture(wide ? "list-medium" : "list-small")
    button.tap()
    sleep(4)
  }

  /// Everything of our name that is larger than an icon and smaller than a page, each place once.
  private func placed() -> [CGRect] {
    let mailboxes = named("label BEGINSWITH %@", "Mailbox").allElementsBoundByIndex.map { $0.frame }
    var frames: [CGRect] = []
    for icon in home.icons.allElementsBoundByIndex {
      let frame = icon.frame
      let ours = icon.label.hasPrefix(appName) || icon.label.hasPrefix("Mailbox") || mailboxes.contains { frame.contains(CGPoint(x: $0.midX, y: $0.midY)) }
      if ours, frame.width > 120, frame.height > 120, frame.height < home.frame.height * 0.45, !frames.contains(where: { $0.intersects(frame) }) { frames.append(frame) }
    }
    return frames
  }

  private func list(_ frame: CGRect) -> String { "\(frame.minX),\(frame.minY),\(frame.width),\(frame.height)" }

  // MARK: What is kept

  private func picture(_ title: String) {
    try? XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent("\(title).png"))
  }

  private func keep(_ title: String, _ from: XCUIApplication? = nil) {
    picture(title)
    try? Data((from ?? home).debugDescription.utf8).write(to: out.appendingPathComponent("\(title).txt"))
  }

  private func stop(_ why: String, _ from: XCUIApplication? = nil) -> Stopped {
    print("STOPPED: \(why)")
    keep("stopped", from)
    return Stopped()
  }
}

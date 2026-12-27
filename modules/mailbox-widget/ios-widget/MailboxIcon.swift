import Foundation
#if canImport(CoreGraphics)
import CoreGraphics
#endif

/// The icons of the shortcuts, drawn on 24 by 24 (docs/WIDGET.md, "Look"; the same as in src/art/Icon.tsx).
enum MailboxIcon {
  static let note = "M6 3.5H14.2L19 8.3V19Q19 20.5 17.5 20.5H6.5Q5 20.5 5 19V4.5Q5 3.5 6 3.5ZM14 3.7V7.3Q14 8.5 15.2 8.5H18.8M8.5 12.5H15.5M8.5 16H13"
  static let questions = "M6 3.5H14.2L19 8.3V19Q19 20.5 17.5 20.5H6.5Q5 20.5 5 19V4.5Q5 3.5 6 3.5ZM9.7 10.3C9.7 9.03 10.73 8 12 8C13.27 8 14.3 9.03 14.3 10.3C14.3 11.1 13.9 11.87 13.2 12.3C12.4 12.8 12 13.3 12 14M12 16.7H12.01"
  static let write = "M12 20.8L6.7 11L9.2 3.7H14.8L17.3 11ZM12 20.8V13.2M13.6 11.6C13.6 12.48 12.88 13.2 12 13.2C11.12 13.2 10.4 12.48 10.4 11.6C10.4 10.72 11.12 10 12 10C12.88 10 13.6 10.72 13.6 11.6Z"

  enum Step: Equatable {
    case move(CGPoint), line(CGPoint), quad(CGPoint, CGPoint), curve(CGPoint, CGPoint, CGPoint), close
  }

  /// Reads the part of SVG that these three use: capital M, L, H, V, Q, C and Z. Anything else gives no icon at all, which a test would notice.
  static func steps(_ text: String) -> [Step] {
    var steps: [Step] = []
    var at = CGPoint.zero
    let scanner = Scanner(string: text)
    scanner.charactersToBeSkipped = .whitespaces
    func number() -> CGFloat? { scanner.scanDouble().map { CGFloat($0) } }
    func point() -> CGPoint? {
      guard let x = number(), let y = number() else { return nil }
      return CGPoint(x: x, y: y)
    }
    while !scanner.isAtEnd {
      switch scanner.scanCharacter() {
      case "M":
        guard let to = point() else { return [] }
        at = to
        steps.append(.move(to))
      case "L":
        guard let to = point() else { return [] }
        at = to
        steps.append(.line(to))
      case "H":
        guard let x = number() else { return [] }
        at.x = x
        steps.append(.line(at))
      case "V":
        guard let y = number() else { return [] }
        at.y = y
        steps.append(.line(at))
      case "Q":
        guard let bend = point(), let to = point() else { return [] }
        at = to
        steps.append(.quad(bend, to))
      case "C":
        guard let first = point(), let second = point(), let to = point() else { return [] }
        at = to
        steps.append(.curve(first, second, to))
      case "Z": steps.append(.close)
      default: return []
      }
    }
    return steps
  }
}

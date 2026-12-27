import SwiftUI
import UIKit
import WidgetKit

/// Both sizes of the widget, as docs/WIDGET.md says under "Look".
struct MailboxView: View {
  @Environment(\.colorScheme) private var scheme
  @Environment(\.redactionReasons) private var reasons
  @Environment(\.widgetRenderingMode) private var mode
  @Environment(\.dynamicTypeSize) private var text
  @Environment(\.displayScale) private var density
  /// One line of the sentence. It grows with the letters.
  @ScaledMetric(relativeTo: .body) private var line: CGFloat = 17 * 1.3
  let record: MailboxRecord
  let wide: Bool

  init(record: MailboxRecord, wide: Bool) {
    self.record = record
    self.wide = wide
  }

  static let home = URL(string: "thenote://mailbox")!

  /// The phone is locked, or this stands in for a drawing that is still to come.
  private var quiet: Bool { reasons.contains(.privacy) || reasons.contains(.placeholder) }
  private var shown: MailboxRecord { quiet ? record.hidden : record }
  private var dark: Bool { record.look == .dark || (record.look == .system && scheme == .dark) }
  /// On a tinted or clear home screen iOS takes the card away and keeps of every colour only how opaque it is.
  private var ink: MailboxInk { mode == .fullColor ? (dark ? .dark : .light) : .plain }

  var body: some View {
    GeometryReader { card in
      if wide { row(card.size) } else { picture(min(card.size.width, card.size.height) - 8).frame(width: card.size.width, height: card.size.height) }
    }
    .mailboxCard(dark ? MailboxInk.dark.card : MailboxInk.light.card)
    // Every tap that hits no shortcut.
    .widgetURL(Self.home)
  }

  private func row(_ card: CGSize) -> some View {
    let side = min(card.height - 8, card.width * 0.42)
    let column = max(0, card.width - 10 - side - 4 - 14)
    return HStack(spacing: 4) {
      picture(side)
      Group {
        if text.isAccessibilitySize || (large && column < 160) {
          VStack(spacing: 4) {
            ForEach(MailboxShortcut.reading) { shortcut($0, width: column, icon: false, word: true).frame(maxHeight: .infinity) }
          }
          .padding(.vertical, 8)
        } else {
          // Without the sentence when it needs more lines than it may have, or when both do not fit below each other.
          ViewThatFits(in: .vertical) {
            VStack(alignment: .leading, spacing: 8) {
              sentence
              shortcuts(column)
            }
            shortcuts(column)
          }
          .frame(maxHeight: min(card.height, line * (card.height < 140 ? 1 : 2) + 8 + tall))
        }
      }
      .frame(width: column, alignment: .leading)
      // Larger letters would not fit into the card on any phone.
      .dynamicTypeSize(...DynamicTypeSize.accessibility3)
    }
    .padding(EdgeInsets(top: 0, leading: 10, bottom: 0, trailing: 14))
    .frame(width: card.width, height: card.height)
  }

  private var sentence: some View {
    Text(shown.line)
      .font(.system(.body, design: .serif))
      .lineSpacing(2)
      .multilineTextAlignment(.leading)
      .foregroundColor(ink.text)
      // The mailbox beside it says the same and more.
      .accessibilityHidden(true)
      .mailboxPrivate(quiet)
  }

  private var large: Bool { text >= .xxxLarge }
  private var tall: CGFloat { large ? 48 : 56 }

  private func shortcuts(_ column: CGFloat) -> some View {
    // From this size on three words do not fit beside each other.
    let all = text >= .xxLarge || column < 160 ? MailboxShortcut.reading : MailboxShortcut.all
    let share = (column - 4 * CGFloat(all.count - 1)) / all.reduce(0) { $0 + $1.share }
    return HStack(spacing: 4) {
      ForEach(all) { shortcut($0, width: $0.share * share, icon: !large, word: large || column >= 120).frame(height: tall) }
    }
  }

  private func shortcut(_ which: MailboxShortcut, width: CGFloat, icon: Bool, word: Bool) -> some View {
    Link(destination: which.address) {
      VStack(spacing: 3) {
        if icon {
          MailboxIconShape(steps: which.steps)
            .stroke(style: StrokeStyle(lineWidth: 1.75 * 20 / 24, lineCap: .round, lineJoin: .round))
            .frame(width: 20, height: 20)
        }
        if word { Text(which.name).font(.system(.caption).weight(.medium)).lineLimit(1).fixedSize() }
      }
      .foregroundColor(which.quiet ? ink.muted : ink.text)
      .frame(width: max(0, width))
      .frame(maxHeight: .infinity)
      .background(RoundedRectangle(cornerRadius: 14, style: .continuous).fill(which.quiet ? Color.clear : ink.tile))
      .contentShape(Rectangle())
    }
    .accessibilityLabel(which.name)
    .unredacted()
  }

  private func picture(_ side: CGFloat) -> some View {
    Self.drawing(shown.pictures(dark: dark), side: side, density: density)
      .frame(width: max(0, side), height: max(0, side))
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(shown.label)
      .accessibilityAddTraits(.isImage)
      .mailboxPrivate(quiet)
  }

  /// One picture of the size that is needed: a widget has little memory, and iOS refuses pictures that are too large.
  private static func drawing(_ names: [String], side: CGFloat, density: CGFloat) -> some View {
    let pixels = min(640, max(1, side * density))
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = false
    let area = CGRect(x: 0, y: 0, width: pixels, height: pixels)
    let image = UIGraphicsImageRenderer(size: area.size, format: format).image { _ in
      for name in names {
        guard let file = Bundle.main.url(forResource: name, withExtension: "webp", subdirectory: "drawable-nodpi") else { continue }
        UIImage(contentsOfFile: file.path)?.draw(in: area)
      }
    }
    return Image(uiImage: image).resizable().inItsOwnColors()
  }
}

/// The colours of docs/WIDGET.md.
struct MailboxInk {
  let card, text, muted, tile: Color

  static let light = MailboxInk(card: Color(hex: 0xFFF9F1), text: Color(hex: 0x30242D), muted: Color(hex: 0x64525F), tile: Color(hex: 0xF6ECE0))
  static let dark = MailboxInk(card: Color(hex: 0x30242C), text: Color(hex: 0xF9EEE3), muted: Color(hex: 0xD3C1C7), tile: Color(hex: 0x4A3A44))
  static let plain = MailboxInk(card: .clear, text: .primary, muted: .primary, tile: Color.primary.opacity(0.15))
}

struct MailboxShortcut: Identifiable {
  let name: String
  let steps: [MailboxIcon.Step]
  let address: URL
  /// How wide it is, compared with the others.
  let share: CGFloat
  /// Without a background.
  let quiet: Bool
  var id: String { name }

  static let reading = [
    MailboxShortcut(name: "Notes", steps: MailboxIcon.steps(MailboxIcon.note), address: URL(string: "thenote://mailbox?go=notes")!, share: 50, quiet: false),
    MailboxShortcut(name: "Questions", steps: MailboxIcon.steps(MailboxIcon.questions), address: URL(string: "thenote://mailbox?go=questions")!, share: 68, quiet: false),
  ]
  static let all = reading + [
    MailboxShortcut(name: "Write", steps: MailboxIcon.steps(MailboxIcon.write), address: URL(string: "thenote://mailbox?go=write")!, share: 46, quiet: true),
  ]
}

struct MailboxIconShape: Shape {
  let steps: [MailboxIcon.Step]

  func path(in area: CGRect) -> Path {
    var path = Path()
    for step in steps {
      switch step {
      case let .move(to): path.move(to: to)
      case let .line(to): path.addLine(to: to)
      case let .quad(bend, to): path.addQuadCurve(to: to, control: bend)
      case let .curve(first, second, to): path.addCurve(to: to, control1: first, control2: second)
      case .close: path.closeSubpath()
      }
    }
    return path.applying(CGAffineTransform(scaleX: area.width / 24, y: area.height / 24))
  }
}

private extension Color {
  init(hex: UInt32) {
    self.init(.sRGB, red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255, opacity: 1)
  }
}

private extension Image {
  /// Also on a tinted or clear home screen, where the mailbox would otherwise be one pale shape.
  @ViewBuilder func inItsOwnColors() -> some View {
    if #available(iOS 18.0, *) { widgetAccentedRenderingMode(.fullColor) } else { self }
  }
}

private extension View {
  @ViewBuilder func mailboxCard(_ color: Color) -> some View {
    if #available(iOS 17.0, *) { containerBackground(color, for: .widget) } else { background(color) }
  }

  /// iOS covers it while the phone is locked, unless what is drawn tells nothing already.
  @ViewBuilder func mailboxPrivate(_ quiet: Bool) -> some View {
    if quiet { unredacted() } else { privacySensitive() }
  }
}

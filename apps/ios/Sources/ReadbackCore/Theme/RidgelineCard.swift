#if canImport(SwiftUI)
import SwiftUI

/// Card container styled to match the dashboard's `.card` look: surface
/// background, hairline border, generous padding, subtle shadow.
public struct RidgelineCard<Content: View>: View {
    private let content: Content

    public init(@ViewBuilder content: () -> Content) {
        self.content = content()
    }

    public var body: some View {
        content
            .padding(.horizontal, 18)
            .padding(.vertical, 16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .fill(RidgelineTheme.adaptiveSurface)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .stroke(RidgelineTheme.adaptiveBorder, lineWidth: 1)
            )
            .shadow(color: Color.black.opacity(0.04), radius: 6, y: 2)
    }
}

/// Inline label/value row used inside `RidgelineCard` for detail screens.
public struct RidgelineDetailRow: View {
    private let label: String
    private let value: String
    private let valueColor: Color?
    private let isLast: Bool

    public init(label: String, value: String, valueColor: Color? = nil, isLast: Bool = false) {
        self.label = label
        self.value = value
        self.valueColor = valueColor
        self.isLast = isLast
    }

    public var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .firstTextBaseline) {
                Text(label).ridgelineEyebrow()
                Spacer(minLength: 12)
                Text(value)
                    .font(.system(size: 15, weight: .medium))
                    .foregroundStyle(valueColor ?? RidgelineTheme.adaptiveForeground)
                    .multilineTextAlignment(.trailing)
            }
            .padding(.vertical, 12)
            if !isLast {
                Divider().background(RidgelineTheme.adaptiveBorder)
            }
        }
    }
}
#endif

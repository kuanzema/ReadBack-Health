#if canImport(SwiftUI)
import SwiftUI

/// Typography helpers that match the dashboard's Inter-based scale.
/// We use SF Pro on iOS (the system default) at the dashboard's weights and
/// tracking — close enough to Inter that they read as the same family.
public enum RidgelineTypography {
    /// Uppercase eyebrow / small-caps label used above section headers and
    /// detail rows (e.g. "PROVIDER", "WHEN"). Matches the dashboard's
    /// `text-[11px] uppercase tracking-[0.12em] font-semibold`.
    public static func eyebrow() -> some ViewModifier { Eyebrow() }
    /// Heading used for screen titles ("Appointments", "Pay copay").
    public static func display() -> some ViewModifier { Display() }
    /// Tabular figures for money / MRNs.
    public static func tabularBody() -> some ViewModifier { TabularBody() }
}

private struct Eyebrow: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(.system(size: 11, weight: .semibold))
            .tracking(1.4)
            .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
            .textCase(.uppercase)
    }
}

private struct Display: ViewModifier {
    func body(content: Content) -> some View {
        content
            .font(.system(size: 28, weight: .bold))
            .tracking(-0.2)
            .foregroundStyle(RidgelineTheme.adaptiveForeground)
    }
}

private struct TabularBody: ViewModifier {
    func body(content: Content) -> some View {
        content.monospacedDigit()
    }
}

extension View {
    public func ridgelineEyebrow() -> some View { modifier(Eyebrow()) }
    public func ridgelineDisplay() -> some View { modifier(Display()) }
    public func ridgelineTabular() -> some View { modifier(TabularBody()) }
}
#endif

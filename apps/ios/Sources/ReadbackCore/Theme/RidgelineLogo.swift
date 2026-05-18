#if canImport(SwiftUI)
import SwiftUI

/// SwiftUI mark for Ridgeline Health — two mountain peaks with a heartbeat
/// pulse line beneath, on a rounded-square brand-gradient background.
/// Matches `apps/dashboard/components/brand/ridgeline-logo.tsx`.
public struct RidgelineLogo: View {
    public enum Size { case small, medium, large }

    private let size: Size

    public init(size: Size = .medium) {
        self.size = size
    }

    public var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
                .fill(
                    LinearGradient(
                        colors: [RidgelineTheme.brand, RidgelineTheme.brandDeep],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing,
                    )
                )

            RidgelinePath()
                .stroke(Color.white, style: StrokeStyle(lineWidth: strokeWidth, lineCap: .round, lineJoin: .round))
                .padding(padding)
        }
        .frame(width: dimension, height: dimension)
        .shadow(color: RidgelineTheme.brand.opacity(0.25), radius: shadowRadius, y: 4)
    }

    private var dimension: CGFloat {
        switch size {
        case .small: return 28
        case .medium: return 40
        case .large: return 64
        }
    }
    private var cornerRadius: CGFloat { dimension * 0.26 }
    private var padding: CGFloat { dimension * 0.18 }
    private var strokeWidth: CGFloat { dimension * 0.07 }
    private var shadowRadius: CGFloat { dimension * 0.2 }
}

private struct RidgelinePath: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        let w = rect.width
        let h = rect.height
        // Two mountain peaks (ridges) across the top 65% of the canvas.
        p.move(to: CGPoint(x: 0, y: h * 0.66))
        p.addLine(to: CGPoint(x: w * 0.30, y: h * 0.22))
        p.addLine(to: CGPoint(x: w * 0.50, y: h * 0.50))
        p.addLine(to: CGPoint(x: w * 0.72, y: h * 0.18))
        p.addLine(to: CGPoint(x: w, y: h * 0.66))
        // Pulse line below.
        let pulseY = h * 0.86
        p.move(to: CGPoint(x: 0, y: pulseY))
        p.addLine(to: CGPoint(x: w * 0.28, y: pulseY))
        p.addLine(to: CGPoint(x: w * 0.36, y: pulseY - h * 0.10))
        p.addLine(to: CGPoint(x: w * 0.44, y: pulseY + h * 0.10))
        p.addLine(to: CGPoint(x: w * 0.52, y: pulseY - h * 0.04))
        p.addLine(to: CGPoint(x: w * 0.60, y: pulseY))
        p.addLine(to: CGPoint(x: w, y: pulseY))
        return p
    }
}

/// Horizontal lockup: logo mark + "Ridgeline Health" wordmark.
public struct RidgelineWordmark: View {
    private let subtitle: String?

    public init(subtitle: String? = nil) {
        self.subtitle = subtitle
    }

    public var body: some View {
        HStack(alignment: .center, spacing: 12) {
            RidgelineLogo(size: .small)
            VStack(alignment: .leading, spacing: 2) {
                Text("Ridgeline Health")
                    .font(.system(size: 17, weight: .semibold, design: .default))
                    .foregroundStyle(RidgelineTheme.adaptiveForeground)
                if let subtitle {
                    Text(subtitle.uppercased())
                        .font(.system(size: 9, weight: .semibold))
                        .tracking(1.2)
                        .foregroundStyle(RidgelineTheme.brand)
                }
            }
        }
    }
}
#endif

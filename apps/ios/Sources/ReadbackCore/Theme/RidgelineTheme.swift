#if canImport(SwiftUI)
import SwiftUI

/// Ridgeline Health design tokens, mirrored from the web dashboard's CSS
/// variable system (apps/dashboard/app/globals.css). Keep these in sync if
/// the dashboard's tokens change.
public enum RidgelineTheme {
    // MARK: Brand

    /// Primary teal — buttons, active states, logo gradient base.
    public static let brand = Color(hex: 0x05999A)
    /// Darker teal — logo gradient end, pressed states.
    public static let brandDeep = Color(hex: 0x00676A)
    /// Soft teal background for callouts and pills.
    public static let brandSoft = Color(hex: 0xE7F3F3)

    // MARK: Neutrals (light mode)

    public static let background = Color(hex: 0xFBFDFE)
    public static let surface = Color.white
    public static let muted = Color(hex: 0xF0F4F6)
    public static let border = Color(hex: 0xDDE2E6)
    public static let foreground = Color(hex: 0x0D1216)
    public static let mutedForeground = Color(hex: 0x616A71)

    // MARK: Semantic

    public static let success = Color(hex: 0x05996B)
    public static let destructive = Color(hex: 0xE7000B)

    // MARK: Adaptive (auto dark-mode)

    /// Use these inside SwiftUI views where you want native dark-mode
    /// inversion. Backed by Color(light:dark:) for iOS 17+.
    public static let adaptiveBackground = Color(
        light: Color(hex: 0xFBFDFE),
        dark: Color(hex: 0x0B1012),
    )
    public static let adaptiveSurface = Color(
        light: .white,
        dark: Color(hex: 0x121A1D),
    )
    public static let adaptiveMuted = Color(
        light: Color(hex: 0xF0F4F6),
        dark: Color(hex: 0x1A2226),
    )
    public static let adaptiveBorder = Color(
        light: Color(hex: 0xDDE2E6),
        dark: Color(hex: 0x2A3439),
    )
    public static let adaptiveForeground = Color(
        light: Color(hex: 0x0D1216),
        dark: Color(hex: 0xF1F4F6),
    )
    public static let adaptiveMutedForeground = Color(
        light: Color(hex: 0x616A71),
        dark: Color(hex: 0xA0A8AE),
    )
}

extension Color {
    /// 0xRRGGBB hex literal initializer with optional alpha.
    public init(hex: UInt32, opacity: Double = 1) {
        let r = Double((hex >> 16) & 0xFF) / 255
        let g = Double((hex >> 8) & 0xFF) / 255
        let b = Double(hex & 0xFF) / 255
        self.init(.sRGB, red: r, green: g, blue: b, opacity: opacity)
    }

    /// Adaptive color that resolves differently in light vs. dark mode.
    public init(light: Color, dark: Color) {
        #if canImport(UIKit)
        self.init(uiColor: UIColor { traits in
            traits.userInterfaceStyle == .dark
                ? UIColor(dark)
                : UIColor(light)
        })
        #else
        self = light
        #endif
    }
}
#endif

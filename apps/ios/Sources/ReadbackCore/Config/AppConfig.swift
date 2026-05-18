import Foundation

/// Reads runtime configuration from `Info.plist`. xcconfig files in
/// `apps/ios/ReadbackHealth/Config/` drive the values; SPM tests can also
/// override via `AppConfig.override(...)`.
public enum AppConfig {
    public static var dashboardBaseURL: URL {
        if let override = _override?.dashboardBaseURL { return override }
        if let value = infoString("DASHBOARD_API_BASE_URL"), let url = URL(string: value) {
            return url
        }
        // Sensible local default for SwiftPM `swift test` runs (no Info.plist).
        return URL(string: "http://localhost:3000")!
    }

    private static var _override: Overrides?

    public struct Overrides: Sendable {
        public var dashboardBaseURL: URL?
        public init(dashboardBaseURL: URL? = nil) {
            self.dashboardBaseURL = dashboardBaseURL
        }
    }

    public static func override(with overrides: Overrides?) {
        _override = overrides
    }

    private static func infoString(_ key: String) -> String? {
        guard let value = Bundle.main.object(forInfoDictionaryKey: key) as? String else { return nil }
        return value.isEmpty ? nil : value
    }
}

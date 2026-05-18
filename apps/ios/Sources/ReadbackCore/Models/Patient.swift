import Foundation

/// Minimal patient projection the iOS app needs. The Next.js dashboard returns
/// much more, but v1 only uses these fields.
public struct Patient: Codable, Hashable, Identifiable, Sendable {
    public let id: String
    public let firstName: String
    public let lastName: String
    public let preferredLanguage: String?
    public let phone: String?
    public let email: String?

    public var displayName: String {
        "\(firstName) \(lastName)".trimmingCharacters(in: .whitespaces)
    }

    enum CodingKeys: String, CodingKey {
        case id
        case firstName = "first_name"
        case lastName = "last_name"
        case preferredLanguage = "preferred_language"
        case phone
        case email
    }
}

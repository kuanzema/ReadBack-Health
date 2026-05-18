import Foundation

/// Mirror of `FollowUpAppointmentSchema` in packages/contracts/src/followup.ts.
/// Fields are snake_case to match the wire format that the Next.js API returns.
public struct Appointment: Codable, Hashable, Identifiable, Sendable {
    public let appointmentId: String
    public let providerName: String
    public let locationName: String
    public let startAt: Date
    public let startDisplay: String
    public let copayCents: Int?
    public let currency: String?

    public var id: String { appointmentId }

    public var copayDollars: Decimal? {
        guard let cents = copayCents else { return nil }
        return Decimal(cents) / 100
    }

    enum CodingKeys: String, CodingKey {
        case appointmentId = "appointment_id"
        case providerName = "provider_name"
        case locationName = "location_name"
        case startAt = "start_at"
        case startDisplay = "start_display"
        case copayCents = "copay_cents"
        case currency
    }

    public init(
        appointmentId: String,
        providerName: String,
        locationName: String,
        startAt: Date,
        startDisplay: String,
        copayCents: Int? = nil,
        currency: String? = nil
    ) {
        self.appointmentId = appointmentId
        self.providerName = providerName
        self.locationName = locationName
        self.startAt = startAt
        self.startDisplay = startDisplay
        self.copayCents = copayCents
        self.currency = currency
    }
}

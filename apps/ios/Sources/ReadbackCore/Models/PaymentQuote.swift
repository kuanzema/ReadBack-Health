import Foundation

/// Mirror of `PaymentQuoteSchema` in packages/contracts/src/followup.ts.
public struct PaymentQuote: Codable, Hashable, Identifiable, Sendable {
    public enum Status: String, Codable, Sendable {
        case estimated
        case unavailable
        case linkCreated = "link_created"
        case paid
        case refunded
        case expired
        case failed
    }

    public let paymentQuoteId: String
    public let patientId: String
    public let appointmentId: String
    public let copayCents: Int
    public let currency: String
    public let status: Status
    public let paymentUrl: URL?
    public let provider: String?
    public let providerQuoteId: String?
    public let providerX402Url: URL?
    public let providerMppUrl: URL?
    public let depositAddresses: [PaymentDepositAddress]?
    public let expiresAt: Date?
    public let createdAt: Date?
    public let paidAt: Date?

    public var id: String { paymentQuoteId }
    public var isPayable: Bool {
        status == .linkCreated || status == .estimated
    }

    public func depositAddress(for chain: PaymentDepositAddress.Chain) -> PaymentDepositAddress? {
        depositAddresses?.first { $0.chain == chain }
    }

    enum CodingKeys: String, CodingKey {
        case paymentQuoteId = "payment_quote_id"
        case patientId = "patient_id"
        case appointmentId = "appointment_id"
        case copayCents = "copay_cents"
        case currency
        case status
        case paymentUrl = "payment_url"
        case provider
        case providerQuoteId = "provider_quote_id"
        case providerX402Url = "provider_x402_url"
        case providerMppUrl = "provider_mpp_url"
        case depositAddresses = "deposit_addresses"
        case expiresAt = "expires_at"
        case createdAt = "created_at"
        case paidAt = "paid_at"
    }
}

public struct PaymentDepositAddress: Codable, Hashable, Sendable {
    public enum Chain: String, Codable, Sendable {
        case solana
        case base
        case ethereum
        case polygon
        case tempo
    }

    public let chain: Chain
    public let address: String
    public let tokenMint: String?
    public let tokenDecimals: Int?
    public let label: String?

    enum CodingKeys: String, CodingKey {
        case chain
        case address
        case tokenMint = "token_mint"
        case tokenDecimals = "token_decimals"
        case label
    }
}

/// Request body for `POST /api/payments/quote`.
public struct PaymentQuoteCreateRequest: Codable, Hashable, Sendable {
    public let patientId: String
    public let appointmentId: String
    public let copayCents: Int
    public let currency: String?
    public let description: String?
    public let callbackUrl: URL?
    public let expiresInMinutes: Int?

    public init(
        patientId: String,
        appointmentId: String,
        copayCents: Int,
        currency: String? = "USD",
        description: String? = nil,
        callbackUrl: URL? = nil,
        expiresInMinutes: Int? = nil
    ) {
        self.patientId = patientId
        self.appointmentId = appointmentId
        self.copayCents = copayCents
        self.currency = currency
        self.description = description
        self.callbackUrl = callbackUrl
        self.expiresInMinutes = expiresInMinutes
    }

    enum CodingKeys: String, CodingKey {
        case patientId = "patient_id"
        case appointmentId = "appointment_id"
        case copayCents = "copay_cents"
        case currency
        case description
        case callbackUrl = "callback_url"
        case expiresInMinutes = "expires_in_minutes"
    }
}

import Foundation

public actor PaymentService {
    public let client: APIClient

    public init(client: APIClient) {
        self.client = client
    }

    public init(baseURL: URL = AppConfig.dashboardBaseURL) {
        self.client = APIClient(baseURL: baseURL)
    }

    public func createCopayQuote(
        patientId: String,
        appointmentId: String,
        copayCents: Int
    ) async throws -> PaymentQuote {
        let body = PaymentQuoteCreateRequest(
            patientId: patientId,
            appointmentId: appointmentId,
            copayCents: copayCents
        )
        let endpoint = try Endpoint.createPaymentQuote(body)
        return try await client.send(endpoint)
    }

    public func fetchQuote(id: String) async throws -> PaymentQuote {
        try await client.send(Endpoint.paymentQuote(id: id))
    }

    /// Dev-only: flips a quote's status to `paid` server-side. Used by the iOS
    /// demo flow to simulate a successful copay payment from the patient's
    /// PaySponge wallet to the hospital's PaySponge wallet without requiring
    /// a third-party wallet on the device or actual on-chain USDC movement.
    public func markPaidForDemo(paymentQuoteId: String) async throws -> PaymentQuote {
        let endpoint = try Endpoint.devMarkPaid(paymentQuoteId: paymentQuoteId)
        return try await client.send(endpoint)
    }

    /// Real wallet-to-wallet transfer: hits the dashboard's /api/payments/transfer
    /// route which drives the patient wallet's PaySponge MCP endpoint to send
    /// USDC on-chain to the hospital wallet, then applies the paid event locally.
    public func transferCopay(paymentQuoteId: String, chain: String? = nil) async throws -> TransferReceipt {
        let endpoint = try Endpoint.transferCopay(paymentQuoteId: paymentQuoteId, chain: chain)
        return try await client.send(endpoint)
    }
}

public struct TransferReceipt: Decodable, Sendable {
    public let quote: PaymentQuote
    public let transfer: TransferDetails

    public struct TransferDetails: Decodable, Sendable {
        public let chain: String
        public let to: String
        public let amount: String
        public let txSignature: String?
        public let message: String?
    }
}

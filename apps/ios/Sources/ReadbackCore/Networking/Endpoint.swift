import Foundation

public struct Endpoint: Sendable {
    public enum Method: String, Sendable { case get = "GET", post = "POST" }

    public let method: Method
    public let path: String
    public let query: [URLQueryItem]
    public let body: Data?

    public init(method: Method = .get, path: String, query: [URLQueryItem] = [], body: Data? = nil) {
        self.method = method
        self.path = path
        self.query = query
        self.body = body
    }

    public static func appointments(patientId: String) -> Endpoint {
        Endpoint(method: .get, path: "/api/appointments", query: [URLQueryItem(name: "patient_id", value: patientId)])
    }

    public static func createPaymentQuote(_ request: PaymentQuoteCreateRequest) throws -> Endpoint {
        let body = try APIClient.jsonEncoder.encode(request)
        return Endpoint(method: .post, path: "/api/payments/quote", body: body)
    }

    public static func paymentQuote(id: String) -> Endpoint {
        Endpoint(method: .get, path: "/api/payments/quote/\(id)")
    }

    public static func devMarkPaid(paymentQuoteId: String) throws -> Endpoint {
        struct Body: Encodable { let payment_quote_id: String }
        let body = try APIClient.jsonEncoder.encode(Body(payment_quote_id: paymentQuoteId))
        return Endpoint(method: .post, path: "/api/payments/dev/mark-paid", body: body)
    }

    public static func transferCopay(paymentQuoteId: String, chain: String? = nil) throws -> Endpoint {
        struct Body: Encodable {
            let payment_quote_id: String
            let chain: String?
        }
        let body = try APIClient.jsonEncoder.encode(Body(payment_quote_id: paymentQuoteId, chain: chain))
        return Endpoint(method: .post, path: "/api/payments/transfer", body: body)
    }
}

import Foundation

public enum APIError: LocalizedError, Sendable, Equatable {
    case invalidResponse
    case http(status: Int, body: String?)
    case decoding(description: String)
    case transport(description: String)

    public var errorDescription: String? {
        switch self {
        case .invalidResponse:
            return "Server returned a malformed response."
        case .http(let status, let body):
            let snippet = (body?.prefix(200)).map(String.init) ?? ""
            return "Server returned HTTP \(status). \(snippet)"
        case .decoding(let description):
            return "Couldn't parse server response: \(description)"
        case .transport(let description):
            return "Network error: \(description)"
        }
    }

    public var failureReason: String? { errorDescription }
}

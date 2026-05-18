import Foundation

/// Builds wallet-native deep links so a copay can be paid in one tap.
/// Falls back gracefully if the deposit address or token info is missing.
public enum PaymentDeepLink {
    /// EIP-681 URI for a Base-mainnet USDC transfer.
    /// Spec: https://eips.ethereum.org/EIPS/eip-681
    /// Result example:
    ///   ethereum:0x833589…@8453/transfer?address=<recipient>&uint256=1000000
    public static func eip681BaseUSDC(quote: PaymentQuote) -> URL? {
        guard
            let deposit = quote.depositAddress(for: .base),
            let token = deposit.tokenMint,
            let amount = onChainAmount(cents: quote.copayCents, decimals: deposit.tokenDecimals ?? 6)
        else { return nil }
        var components = URLComponents()
        components.scheme = "ethereum"
        components.path = "\(token)@8453/transfer"
        components.queryItems = [
            URLQueryItem(name: "address", value: deposit.address),
            URLQueryItem(name: "uint256", value: amount),
        ]
        return components.url
    }

    /// Solana Pay URI for a USDC SPL transfer.
    /// Spec: https://docs.solanapay.com/spec
    /// Result example:
    ///   solana:<recipient>?amount=1&spl-token=EPjFWdd5…&label=Ridgeline%20Hospital
    public static func solanaPayUSDC(quote: PaymentQuote, label: String? = nil, message: String? = nil) -> URL? {
        guard let deposit = quote.depositAddress(for: .solana) else { return nil }
        let amount = displayAmount(cents: quote.copayCents)
        var components = URLComponents()
        components.scheme = "solana"
        components.path = deposit.address
        var items: [URLQueryItem] = [URLQueryItem(name: "amount", value: amount)]
        if let mint = deposit.tokenMint {
            items.append(URLQueryItem(name: "spl-token", value: mint))
        }
        if let label, !label.isEmpty {
            items.append(URLQueryItem(name: "label", value: label))
        }
        if let message, !message.isEmpty {
            items.append(URLQueryItem(name: "message", value: message))
        }
        items.append(URLQueryItem(name: "reference", value: quote.providerQuoteId ?? quote.paymentQuoteId))
        components.queryItems = items
        return components.url
    }

    /// Convert cents → on-chain integer string at the given token decimals.
    /// USDC is 6 decimals on both Solana and Base, so 100 cents → "1000000".
    private static func onChainAmount(cents: Int, decimals: Int) -> String? {
        guard cents >= 0, decimals >= 2 else { return nil }
        // cents are 1/100 of a dollar; on-chain integer is dollars * 10^decimals.
        // dollars * 10^decimals == cents * 10^(decimals - 2).
        let exponent = decimals - 2
        var s = String(cents)
        if exponent > 0 {
            s.append(String(repeating: "0", count: exponent))
        }
        return s
    }

    /// Solana Pay's `amount` parameter is a decimal in token units, not on-chain integer.
    /// 100 cents → "1" (one USDC).
    private static func displayAmount(cents: Int) -> String {
        let dollars = Double(cents) / 100
        if dollars.truncatingRemainder(dividingBy: 1) == 0 {
            return String(Int(dollars))
        }
        return String(format: "%.2f", dollars)
    }
}

import XCTest
@testable import ReadbackCore

final class PaymentDeepLinkTests: XCTestCase {
    private func ridgelineQuote() -> PaymentQuote {
        PaymentQuote(
            paymentQuoteId: "pq_pl_demo",
            patientId: "pt-demo",
            appointmentId: "appt_demo_1",
            copayCents: 100,
            currency: "USD",
            status: .linkCreated,
            paymentUrl: URL(string: "https://wallet.paysponge.com/pay/pl_demo"),
            provider: "paysponge",
            providerQuoteId: "pl_demo",
            providerX402Url: nil,
            providerMppUrl: nil,
            depositAddresses: [
                PaymentDepositAddress(
                    chain: .solana,
                    address: "BPLpLALdzEkw7xfxwz1qCwZizoX1fT5FTm1vRS4pzkMx",
                    tokenMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
                    tokenDecimals: 6,
                    label: "USDC on Solana"
                ),
                PaymentDepositAddress(
                    chain: .base,
                    address: "0xa2676C7F2f8783Bf86B2E87a29525C741E0a1009",
                    tokenMint: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
                    tokenDecimals: 6,
                    label: "USDC on Base"
                ),
            ],
            expiresAt: nil,
            createdAt: nil,
            paidAt: nil
        )
    }

    func testBuildsEIP681BaseURIWithCorrectAmount() throws {
        let url = try XCTUnwrap(PaymentDeepLink.eip681BaseUSDC(quote: ridgelineQuote()))
        XCTAssertEqual(url.scheme, "ethereum")
        let s = url.absoluteString
        XCTAssertTrue(s.contains("0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913@8453/transfer"), s)
        XCTAssertTrue(s.contains("address=0xa2676C7F2f8783Bf86B2E87a29525C741E0a1009"), s)
        XCTAssertTrue(s.contains("uint256=1000000"), "100 cents at 6 decimals = 1,000,000 base units. got: \(s)")
    }

    func testBuildsSolanaPayURIWithMintAndLabel() throws {
        let url = try XCTUnwrap(
            PaymentDeepLink.solanaPayUSDC(
                quote: ridgelineQuote(),
                label: "Ridgeline Hospital",
                message: "Copay for appointment appt_demo_1"
            )
        )
        XCTAssertEqual(url.scheme, "solana")
        let s = url.absoluteString
        XCTAssertTrue(s.contains("BPLpLALdzEkw7xfxwz1qCwZizoX1fT5FTm1vRS4pzkMx"), s)
        XCTAssertTrue(s.contains("amount=1"), s)
        XCTAssertTrue(s.contains("spl-token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"), s)
        XCTAssertTrue(s.contains("label=Ridgeline%20Hospital"), s)
    }

    func testReturnsNilWhenAddressMissing() {
        let quote = PaymentQuote(
            paymentQuoteId: "x", patientId: "x", appointmentId: "x",
            copayCents: 100, currency: "USD", status: .linkCreated,
            paymentUrl: nil, provider: nil, providerQuoteId: nil,
            providerX402Url: nil, providerMppUrl: nil,
            depositAddresses: nil,
            expiresAt: nil, createdAt: nil, paidAt: nil
        )
        XCTAssertNil(PaymentDeepLink.eip681BaseUSDC(quote: quote))
        XCTAssertNil(PaymentDeepLink.solanaPayUSDC(quote: quote))
    }
}

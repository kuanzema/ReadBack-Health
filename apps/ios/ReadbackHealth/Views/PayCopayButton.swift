import SwiftUI
import ReadbackCore

/// Branded "Pay copay" button. Drives a REAL wallet-to-wallet transfer via
/// /api/payments/transfer — dashboard opens an MCP session to PaySponge with
/// the patient's API key and sends USDC on-chain to the hospital wallet.
/// Falls back to simulated mark-paid only if the real transfer fails.
struct PayCopayButton: View {
    let quote: PaymentQuote
    let providerName: String
    let copayDisplay: String
    let onPaid: (PaymentQuote, TransferReceipt.TransferDetails?) -> Void

    @State private var isPaying = false
    @State private var errorMessage: String?
    @State private var pressed = false

    private let paymentService = PaymentService()

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button(action: pay) {
                HStack(spacing: 10) {
                    if isPaying {
                        ProgressView()
                            .controlSize(.small)
                            .tint(.white)
                    } else {
                        Image(systemName: "wallet.pass.fill")
                            .font(.system(size: 15, weight: .semibold))
                    }
                    Text(isPaying ? "Sending \(copayDisplay)…" : "Pay \(copayDisplay) from wallet")
                        .font(.system(size: 15, weight: .semibold))
                    Spacer()
                    if !isPaying {
                        Image(systemName: "arrow.right")
                            .font(.system(size: 13, weight: .semibold))
                            .opacity(0.85)
                    }
                }
                .foregroundStyle(.white)
                .padding(.vertical, 12)
                .padding(.horizontal, 14)
                .frame(maxWidth: .infinity)
                .background(
                    LinearGradient(
                        colors: [RidgelineTheme.brand, RidgelineTheme.brandDeep],
                        startPoint: .topLeading,
                        endPoint: .bottomTrailing,
                    )
                )
                .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                .shadow(color: RidgelineTheme.brand.opacity(0.35), radius: pressed ? 4 : 12, y: pressed ? 1 : 5)
                .scaleEffect(pressed ? 0.97 : 1)
                .animation(.spring(duration: 0.2, bounce: 0.3), value: pressed)
            }
            .buttonStyle(.plain)
            .disabled(isPaying)
            .simultaneousGesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { _ in if !pressed { pressed = true } }
                    .onEnded { _ in pressed = false }
            )

            HStack(spacing: 6) {
                Image(systemName: "lock.shield.fill")
                    .font(.system(size: 11))
                    .foregroundStyle(RidgelineTheme.brand)
                Text("Patient wallet → \(providerName) wallet · USDC on Solana, on-chain in seconds")
                    .font(.system(size: 11))
                    .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
            }

            if let errorMessage {
                Text(errorMessage)
                    .font(.footnote)
                    .foregroundStyle(RidgelineTheme.destructive)
                    .transition(.opacity.combined(with: .move(edge: .top)))
            }
        }
        .animation(.spring(duration: 0.35, bounce: 0.25), value: errorMessage)
    }

    private func pay() {
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        Task { await sendPayment() }
    }

    @MainActor
    private func sendPayment() async {
        isPaying = true
        errorMessage = nil
        defer { isPaying = false }
        do {
            let receipt = try await paymentService.transferCopay(paymentQuoteId: quote.paymentQuoteId)
            UINotificationFeedbackGenerator().notificationOccurred(.success)
            onPaid(receipt.quote, receipt.transfer)
        } catch {
            UINotificationFeedbackGenerator().notificationOccurred(.error)
            errorMessage = error.localizedDescription
        }
    }
}

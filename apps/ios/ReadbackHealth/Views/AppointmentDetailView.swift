import SwiftUI
import ReadbackCore

struct AppointmentDetailView: View {
    let appointment: Appointment

    @State private var quote: PaymentQuote?
    @State private var isLoadingQuote = false
    @State private var errorMessage: String?
    @State private var lastTransfer: TransferReceipt.TransferDetails?

    private let paymentService = PaymentService()

    var body: some View {
        ZStack {
            RidgelineTheme.adaptiveBackground.ignoresSafeArea()

            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    header
                    visitCard
                    if let cents = appointment.copayCents, cents > 0 {
                        copayCard(cents: cents)
                    }
                    footerNote
                }
                .padding(.horizontal, 18)
                .padding(.top, 4)
                .padding(.bottom, 36)
            }
            .refreshable { await loadQuote(force: true) }
        }
        .navigationTitle("Appointment")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(RidgelineTheme.adaptiveBackground, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .tint(RidgelineTheme.brand)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await loadQuote(force: true) }
                } label: {
                    Image(systemName: "arrow.clockwise")
                }
            }
        }
        .task { await loadQuoteIfNeeded() }
        .onAppear { Task { await loadQuote(force: true) } }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("VISIT").ridgelineEyebrow()
            Text(appointment.providerName).ridgelineDisplay()
            Text(appointment.startDisplay)
                .font(.system(size: 15, weight: .medium))
                .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                .ridgelineTabular()
        }
        .padding(.top, 12)
    }

    private var visitCard: some View {
        RidgelineCard {
            VStack(spacing: 0) {
                RidgelineDetailRow(label: "Provider", value: appointment.providerName)
                RidgelineDetailRow(label: "When", value: appointment.startDisplay)
                RidgelineDetailRow(label: "Where", value: appointment.locationName, isLast: true)
            }
        }
    }

    private func copayCard(cents: Int) -> some View {
        RidgelineCard {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .firstTextBaseline) {
                    Text("COPAY").ridgelineEyebrow()
                    Spacer()
                    Text(formatted(cents: cents))
                        .font(.system(size: 22, weight: .bold))
                        .foregroundStyle(RidgelineTheme.adaptiveForeground)
                        .ridgelineTabular()
                }

                if let quote {
                    if quote.status == .paid {
                        paidBadge(quote: quote)
                            .transition(
                                .asymmetric(
                                    insertion: .scale(scale: 0.85).combined(with: .opacity),
                                    removal: .opacity,
                                ),
                            )
                    } else {
                        PayCopayButton(
                            quote: quote,
                            providerName: appointment.providerName,
                            copayDisplay: formatted(cents: cents),
                            onPaid: { updated, transfer in
                                withAnimation(.spring(duration: 0.55, bounce: 0.35)) {
                                    self.quote = updated
                                    self.lastTransfer = transfer
                                }
                            },
                        )
                        .transition(.opacity)
                    }
                } else if isLoadingQuote {
                    HStack(spacing: 10) {
                        ProgressView().controlSize(.small)
                        Text("Preparing payment link…")
                            .font(.footnote)
                            .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                    }
                } else if let errorMessage {
                    VStack(alignment: .leading, spacing: 8) {
                        Text(errorMessage)
                            .font(.footnote)
                            .foregroundStyle(RidgelineTheme.destructive)
                        Button("Try again") { Task { await loadQuote() } }
                            .buttonStyle(.bordered)
                            .tint(RidgelineTheme.brand)
                    }
                } else {
                    Button("Prepare payment link") { Task { await loadQuote() } }
                        .buttonStyle(.borderedProminent)
                        .tint(RidgelineTheme.brand)
                }
            }
        }
    }

    private func paidBadge(quote: PaymentQuote) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 12) {
                ZStack {
                    Circle().fill(RidgelineTheme.success.opacity(0.15))
                    Image(systemName: "checkmark")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(RidgelineTheme.success)
                }
                .frame(width: 36, height: 36)

                VStack(alignment: .leading, spacing: 2) {
                    Text("Paid")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(RidgelineTheme.success)
                    Text(quote.paidAt.map { formatTime($0) } ?? "Receipt on file")
                        .font(.system(size: 12))
                        .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                }
                Spacer()
            }

            if let sig = lastTransfer?.txSignature {
                HStack(spacing: 4) {
                    Image(systemName: "link")
                        .font(.system(size: 10))
                        .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                    Text(shortenedSignature(sig))
                        .font(.system(size: 11, weight: .medium, design: .monospaced))
                        .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                        .lineLimit(1)
                }
            }
        }
        .padding(12)
        .background(RoundedRectangle(cornerRadius: 12).fill(RidgelineTheme.success.opacity(0.08)))
    }

    private func shortenedSignature(_ sig: String) -> String {
        guard sig.count > 16 else { return sig }
        let prefix = sig.prefix(8)
        let suffix = sig.suffix(8)
        return "\(prefix)…\(suffix)"
    }

    private var footerNote: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Payments are settled wallet-to-wallet via PaySponge — no card details stored.")
                .font(.system(size: 11))
                .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
        }
        .padding(.horizontal, 4)
    }

    private func loadQuoteIfNeeded() async {
        guard let cents = appointment.copayCents, cents > 0 else { return }
        await loadQuote()
    }

    /// Fetches the latest quote from the dashboard. When `force` is true,
    /// always refreshes (used by pull-to-refresh and the toolbar button so
    /// the user can re-sync after the server resets the quote for the next
    /// demo run without force-quitting the app).
    private func loadQuote(force: Bool = false) async {
        guard let cents = appointment.copayCents, cents > 0 else { return }
        if !force && quote != nil { return }
        isLoadingQuote = true
        errorMessage = nil
        defer { isLoadingQuote = false }
        do {
            let refreshed = try await paymentService.createCopayQuote(
                patientId: "pt-demo",
                appointmentId: appointment.appointmentId,
                copayCents: cents
            )
            withAnimation(.spring(duration: 0.4, bounce: 0.2)) {
                quote = refreshed
                if refreshed.status != .paid {
                    lastTransfer = nil
                }
            }
        } catch {
            errorMessage = error.localizedDescription
        }
    }

    private func formatted(cents: Int) -> String {
        let dollars = Double(cents) / 100
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = appointment.currency ?? "USD"
        formatter.maximumFractionDigits = (dollars.truncatingRemainder(dividingBy: 1) == 0) ? 0 : 2
        return formatter.string(from: NSNumber(value: dollars)) ?? "$\(cents / 100)"
    }

    private func formatTime(_ date: Date) -> String {
        let f = DateFormatter()
        f.dateStyle = .medium
        f.timeStyle = .short
        return "Paid \(f.string(from: date))"
    }
}

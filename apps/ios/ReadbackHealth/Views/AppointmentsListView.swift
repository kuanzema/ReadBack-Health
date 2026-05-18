import SwiftUI
import ReadbackCore

struct AppointmentsListView: View {
    @State private var appointments: [Appointment] = []
    @State private var isLoading = false
    @State private var errorMessage: String?

    var body: some View {
        NavigationStack {
            ZStack {
                RidgelineTheme.adaptiveBackground.ignoresSafeArea()
                content
            }
            .navigationTitle("")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    RidgelineWordmark(subtitle: "Patient Portal")
                }
            }
            .toolbarBackground(RidgelineTheme.adaptiveBackground, for: .navigationBar)
            .toolbarBackground(.visible, for: .navigationBar)
            .navigationDestination(for: Appointment.self) { appointment in
                AppointmentDetailView(appointment: appointment)
            }
            .task { await reload() }
            .refreshable { await reload() }
        }
        .tint(RidgelineTheme.brand)
    }

    @ViewBuilder
    private var content: some View {
        if isLoading {
            ProgressView("Loading…")
        } else if let errorMessage {
            errorState(message: errorMessage)
        } else if appointments.isEmpty {
            emptyState
        } else {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    headerBlock
                    LazyVStack(spacing: 12) {
                        ForEach(Array(appointments.enumerated()), id: \.element.id) { index, appointment in
                            NavigationLink(value: appointment) {
                                AppointmentCard(appointment: appointment)
                            }
                            .buttonStyle(.plain)
                            .transition(.asymmetric(
                                insertion: .opacity.combined(with: .move(edge: .top)),
                                removal: .opacity,
                            ))
                            .animation(
                                .spring(duration: 0.45, bounce: 0.2).delay(Double(index) * 0.04),
                                value: appointments.count,
                            )
                        }
                    }
                }
                .padding(.horizontal, 18)
                .padding(.bottom, 32)
            }
        }
    }

    private var headerBlock: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("UPCOMING").ridgelineEyebrow()
            Text("Your appointments").ridgelineDisplay()
            Text("Tap a visit to see details and pay your copay ahead of time.")
                .font(.system(size: 14))
                .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
        }
        .padding(.top, 12)
    }

    private var emptyState: some View {
        VStack(spacing: 14) {
            RidgelineLogo(size: .large)
            Text("No upcoming visits")
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(RidgelineTheme.adaptiveForeground)
            Text("New visits appear here as your care team schedules them.")
                .font(.system(size: 14))
                .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 32)
        }
        .padding()
    }

    private func errorState(message: String) -> some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.system(size: 32))
                .foregroundStyle(RidgelineTheme.destructive)
            Text("Couldn't load appointments")
                .font(.headline)
            Text(message)
                .font(.footnote)
                .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 24)
        }
    }

    private func reload() async {
        isLoading = false
        errorMessage = nil
        appointments = [Appointment.demoCopay]
    }
}

extension Appointment {
    static var demoCopay: Appointment {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let startAt = formatter.date(from: "2026-05-18T17:40:00.000Z") ?? Date().addingTimeInterval(86400)
        return Appointment(
            appointmentId: "appt_demo_1",
            providerName: "Dr. Lisa Chen",
            locationName: "Ridgeline Family Health",
            startAt: startAt,
            startDisplay: "May 18 at 10:40 AM",
            copayCents: 100,
            currency: "USD",
        )
    }
}

private struct AppointmentCard: View {
    let appointment: Appointment

    var body: some View {
        RidgelineCard {
            HStack(alignment: .center, spacing: 14) {
                ZStack {
                    Circle()
                        .fill(RidgelineTheme.brandSoft)
                    Image(systemName: "stethoscope")
                        .font(.system(size: 18, weight: .semibold))
                        .foregroundStyle(RidgelineTheme.brandDeep)
                }
                .frame(width: 44, height: 44)

                VStack(alignment: .leading, spacing: 4) {
                    Text(appointment.providerName)
                        .font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(RidgelineTheme.adaptiveForeground)
                    Text(appointment.startDisplay)
                        .font(.system(size: 13))
                        .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                        .ridgelineTabular()
                    Text(appointment.locationName)
                        .font(.system(size: 12))
                        .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                }

                Spacer()

                VStack(alignment: .trailing, spacing: 6) {
                    if let cents = appointment.copayCents, cents > 0 {
                        Text(formatCopay(cents: cents))
                            .font(.system(size: 15, weight: .semibold))
                            .foregroundStyle(RidgelineTheme.brandDeep)
                            .ridgelineTabular()
                        Text("Copay due")
                            .font(.system(size: 10, weight: .semibold))
                            .tracking(1.2)
                            .textCase(.uppercase)
                            .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                    }
                    Image(systemName: "chevron.right")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(RidgelineTheme.adaptiveMutedForeground)
                }
            }
        }
    }

    private func formatCopay(cents: Int) -> String {
        let dollars = Double(cents) / 100
        let formatter = NumberFormatter()
        formatter.numberStyle = .currency
        formatter.currencyCode = appointment.currency ?? "USD"
        formatter.maximumFractionDigits = (dollars.truncatingRemainder(dividingBy: 1) == 0) ? 0 : 2
        return formatter.string(from: NSNumber(value: dollars)) ?? "$\(cents / 100)"
    }
}

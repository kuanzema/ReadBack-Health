import XCTest
@testable import ReadbackCore

final class ModelDecodingTests: XCTestCase {
    func decoder() -> JSONDecoder {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601
        return d
    }

    func fixture(_ name: String) throws -> Data {
        let url = try XCTUnwrap(Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"))
        return try Data(contentsOf: url)
    }

    func testDecodesAppointmentFromContractsFixture() throws {
        let data = try fixture("appointment")
        let appointment = try decoder().decode(Appointment.self, from: data)
        XCTAssertEqual(appointment.appointmentId, "appt_123")
        XCTAssertEqual(appointment.providerName, "Dr. Lisa Chen")
        XCTAssertEqual(appointment.copayCents, 2500)
        XCTAssertEqual(appointment.copayDollars, Decimal(25))
    }

    func testDecodesLinkCreatedPaymentQuote() throws {
        let data = try fixture("payment-quote.link-created")
        let quote = try decoder().decode(PaymentQuote.self, from: data)
        XCTAssertEqual(quote.status, .linkCreated)
        XCTAssertEqual(quote.provider, "paysponge")
        XCTAssertEqual(quote.providerQuoteId, "pl_demo")
        XCTAssertTrue(quote.isPayable)
        XCTAssertNotNil(quote.paymentUrl)
        XCTAssertEqual(quote.providerX402Url?.scheme, "https")
    }

    func testDecodesPaidPaymentQuote() throws {
        let data = try fixture("payment-quote.paid")
        let quote = try decoder().decode(PaymentQuote.self, from: data)
        XCTAssertEqual(quote.status, .paid)
        XCTAssertFalse(quote.isPayable)
        XCTAssertNotNil(quote.paidAt)
    }

    func testEncodesPaymentQuoteCreateRequest() throws {
        let request = PaymentQuoteCreateRequest(
            patientId: "pt-0001",
            appointmentId: "appt_123",
            copayCents: 2500
        )
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        let data = try encoder.encode(request)
        let json = String(data: data, encoding: .utf8) ?? ""
        XCTAssertTrue(json.contains("\"copay_cents\":2500"), "snake_case key missing: \(json)")
        XCTAssertTrue(json.contains("\"patient_id\":\"pt-0001\""))
        XCTAssertTrue(json.contains("\"appointment_id\":\"appt_123\""))
    }
}

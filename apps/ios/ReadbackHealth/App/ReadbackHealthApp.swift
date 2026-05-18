import SwiftUI
import ReadbackCore

@main
struct ReadbackHealthApp: App {
    var body: some Scene {
        WindowGroup {
            AppointmentsListView()
                .tint(RidgelineTheme.brand)
                .preferredColorScheme(nil)
        }
    }
}

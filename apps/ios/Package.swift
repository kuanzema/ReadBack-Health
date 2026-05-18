// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "ReadbackCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "ReadbackCore", targets: ["ReadbackCore"]),
    ],
    targets: [
        .target(name: "ReadbackCore"),
        .testTarget(
            name: "ReadbackCoreTests",
            dependencies: ["ReadbackCore"],
            resources: [.copy("Fixtures")]
        ),
    ]
)

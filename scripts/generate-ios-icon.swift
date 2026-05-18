#!/usr/bin/env swift
// Generates Ridgeline Health iOS image assets.
//
// Modes:
//   icon   — 1024x1024 PNG: teal gradient background + white ridge+pulse marks.
//            Used as the asset catalog AppIcon source (iOS auto-derives smaller sizes).
//   launch — Transparent PNG of just the ridge+pulse strokes in white at the
//            specified scale. Used as the LaunchLogo image on the colored
//            launch screen. Defaults to 3 image variants (1x, 2x, 3x).
//
// Usage:
//   swift scripts/generate-ios-icon.swift icon   <output-path>
//   swift scripts/generate-ios-icon.swift launch <output-dir>

import AppKit
import CoreGraphics

let args = CommandLine.arguments
let mode = args.count > 1 ? args[1] : "icon"

let colorSpace = CGColorSpace(name: CGColorSpace.sRGB)!

func srgb(_ r: UInt32, _ g: UInt32, _ b: UInt32, _ a: CGFloat = 1) -> CGColor {
    CGColor(
        colorSpace: colorSpace,
        components: [CGFloat(r) / 255, CGFloat(g) / 255, CGFloat(b) / 255, a],
    )!
}

/// Renders the ridge + pulse glyph. If `withBackground` is true, paints the
/// teal gradient as the base layer. Otherwise the canvas stays transparent.
func render(dimension: CGFloat, withBackground: Bool) -> Data {
    guard let context = CGContext(
        data: nil,
        width: Int(dimension),
        height: Int(dimension),
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: colorSpace,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue,
    ) else { fatalError("Failed to create CGContext") }

    if withBackground {
        let brand = srgb(0x05, 0x99, 0x9A)
        let brandDeep = srgb(0x00, 0x67, 0x6A)
        let gradient = CGGradient(
            colorsSpace: colorSpace,
            colors: [brand, brandDeep] as CFArray,
            locations: [0, 1],
        )!
        context.drawLinearGradient(
            gradient,
            start: CGPoint(x: 0, y: dimension),
            end: CGPoint(x: dimension, y: 0),
            options: [],
        )
    }

    // The launch logo gets a tighter inset so the strokes feel substantial
    // when scaled down on a phone screen; icon has more breathing room.
    let paddingRatio: CGFloat = withBackground ? 0.18 : 0.10
    let padding = dimension * paddingRatio
    let inset = CGRect(x: padding, y: padding, width: dimension - 2 * padding, height: dimension - 2 * padding)

    func point(_ relX: CGFloat, _ relY: CGFloat) -> CGPoint {
        CGPoint(x: inset.minX + relX * inset.width, y: inset.minY + (1 - relY) * inset.height)
    }

    context.setStrokeColor(srgb(0xFF, 0xFF, 0xFF))
    context.setLineWidth(dimension * 0.07)
    context.setLineCap(.round)
    context.setLineJoin(.round)

    // Two mountain peaks.
    context.beginPath()
    context.move(to: point(0.0, 0.66))
    context.addLine(to: point(0.30, 0.22))
    context.addLine(to: point(0.50, 0.50))
    context.addLine(to: point(0.72, 0.18))
    context.addLine(to: point(1.0, 0.66))
    context.strokePath()

    // Pulse line.
    let pulseY: CGFloat = 0.86
    context.beginPath()
    context.move(to: point(0.0, pulseY))
    context.addLine(to: point(0.28, pulseY))
    context.addLine(to: point(0.36, pulseY + 0.10))
    context.addLine(to: point(0.44, pulseY - 0.10))
    context.addLine(to: point(0.52, pulseY + 0.04))
    context.addLine(to: point(0.60, pulseY))
    context.addLine(to: point(1.0, pulseY))
    context.strokePath()

    guard let cgImage = context.makeImage() else { fatalError("Failed to make CGImage") }
    let bitmap = NSBitmapImageRep(cgImage: cgImage)
    guard let pngData = bitmap.representation(using: .png, properties: [:]) else {
        fatalError("Failed to encode PNG")
    }
    return pngData
}

switch mode {
case "icon":
    let outputPath = args.count > 2 ? args[2] : "Icon-1024.png"
    let data = render(dimension: 1024, withBackground: true)
    try data.write(to: URL(fileURLWithPath: outputPath))
    print("Wrote \(outputPath) (\(data.count) bytes)")

case "launch":
    let outputDir = args.count > 2 ? args[2] : "."
    let url = URL(fileURLWithPath: outputDir, isDirectory: true)
    try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
    let dims: [(name: String, dim: CGFloat)] = [
        ("LaunchLogo.png", 240),
        ("LaunchLogo@2x.png", 480),
        ("LaunchLogo@3x.png", 720),
    ]
    for (name, dim) in dims {
        let data = render(dimension: dim, withBackground: false)
        let path = url.appendingPathComponent(name)
        try data.write(to: path)
        print("Wrote \(path.path) (\(data.count) bytes)")
    }

default:
    FileHandle.standardError.write("Unknown mode: \(mode). Use 'icon' or 'launch'.\n".data(using: .utf8)!)
    exit(1)
}

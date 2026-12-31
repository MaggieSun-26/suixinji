import Cocoa
// 图标：一行字被荧光笔划过，前面打了勾
func draw(_ s: CGFloat, _ pad: CGFloat) -> Data {
  let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(s), pixelsHigh: Int(s), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
  NSGraphicsContext.saveGraphicsState(); NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  let p = s * pad, w = s - 2 * p; func R(_ x: CGFloat, _ y: CGFloat, _ a: CGFloat, _ b: CGFloat) -> NSRect { NSRect(x: p + x * w, y: p + y * w, width: a * w, height: b * w) }
  let ink = NSColor(red: 0.09, green: 0.125, blue: 0.165, alpha: 1)
  ink.setFill(); NSBezierPath(roundedRect: R(0, 0, 1, 1), xRadius: w * 0.225, yRadius: w * 0.225).fill()
  NSColor(red: 1, green: 0.847, blue: 0.29, alpha: 1).setFill(); NSBezierPath(roundedRect: R(0.17, 0.41, 0.66, 0.2), xRadius: w * 0.05, yRadius: w * 0.05).fill()
  NSColor(white: 1, alpha: 0.45).setFill(); for (y, l) in [(0.72, 0.5), (0.235, 0.4)] as [(CGFloat, CGFloat)] { NSBezierPath(roundedRect: R(0.17, y, l, 0.065), xRadius: w * 0.03, yRadius: w * 0.03).fill() }
  let c = NSBezierPath(); c.move(to: NSPoint(x: p + 0.25 * w, y: p + 0.51 * w)); c.line(to: NSPoint(x: p + 0.315 * w, y: p + 0.455 * w)); c.line(to: NSPoint(x: p + 0.43 * w, y: p + 0.565 * w))
  c.lineWidth = w * 0.05; c.lineCapStyle = .round; c.lineJoinStyle = .round; ink.setStroke(); c.stroke()
  NSGraphicsContext.restoreGraphicsState(); return rep.representation(using: .png, properties: [:])!
}
let out = CommandLine.arguments[1]; try! FileManager.default.createDirectory(atPath: out + "/i.iconset", withIntermediateDirectories: true)
for (n, s) in [("16x16", 16), ("16x16@2x", 32), ("32x32", 32), ("32x32@2x", 64), ("128x128", 128), ("128x128@2x", 256), ("256x256", 256), ("256x256@2x", 512), ("512x512", 512), ("512x512@2x", 1024)] { try! draw(CGFloat(s), 0.1).write(to: URL(fileURLWithPath: out + "/i.iconset/icon_\(n).png")) }
for s in [32, 128] { try! draw(CGFloat(s), 0.02).write(to: URL(fileURLWithPath: out + "/icon-\(s).png")) }

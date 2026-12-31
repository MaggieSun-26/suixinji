// 随心记 · 后台小服务。没有窗口，也不在程序坞里出现。
// 面板在 Codex、Claude 的侧边栏里打开；这里只做网页做不到的几件事：
// 读 ChatGPT/Claude 窗口里的文字、留意复制、写剪贴板、打开文件。
// 面板和摘录库都在外面的“程序”文件夹里，以后改那些不用重新授权。
import Cocoa
import ApplicationServices

let TARGETS = ["com.openai.codex": "chatgpt", "com.openai.chat": "chatgpt", "com.anthropic.claudefordesktop": "claude"]
let PROGRAM = ProcessInfo.processInfo.environment["BKBJ_PROGRAM"] ?? { let d = NSHomeDirectory() + "/Library/Application Support/", old = d + "边看边记/程序"; return FileManager.default.fileExists(atPath: old) ? old : d + "随心记/程序" }()
func jsonData(_ o: Any) -> Data { (try? JSONSerialization.data(withJSONObject: o)) ?? Data("{}".utf8) }
struct Oops: Error { let msg: String; init(_ m: String) { msg = m } }

// ── 读窗口里的文字结构 ──
enum Reader {
  static let names = ["AXRole", "AXSubrole", "AXValue", "AXTitle", "AXDOMClassList", "AXDOMIdentifier", "AXChildren", "AXPosition", "AXSize"]
  static let prune: Set<String> = ["AXLandmarkNavigation", "AXLandmarkComplementary", "AXLandmarkBanner", "AXLandmarkSearch"]
  static func attr(_ e: AXUIElement, _ n: String) -> AnyObject? { var v: AnyObject?; return AXUIElementCopyAttributeValue(e, n as CFString, &v) == .success ? v : nil }

  static func dump(_ e: AXUIElement, _ depth: Int, _ left: inout Int, _ end: Date, _ web: inout Bool) -> [String: Any]? {
    if left <= 0 || depth > 90 || Date() > end { return nil }
    left -= 1
    var out: CFArray?
    guard AXUIElementCopyMultipleAttributeValues(e, names as CFArray, AXCopyMultipleAttributeOptions(), &out) == .success, let a = out as? [AnyObject], a.count == names.count else { return nil }
    var n: [String: Any] = [:]
    let role = a[0] as? String ?? "", sub = a[1] as? String ?? ""
    n["r"] = role; if !sub.isEmpty { n["s"] = sub }
    if role == "AXWebArea" { web = true }
    if let s = a[2] as? String { if !s.isEmpty { n["v"] = s } } else if let k = a[2] as? NSNumber { n["v"] = k }
    if let s = a[3] as? String, !s.isEmpty { n["t"] = s }
    if let s = a[4] as? [String], !s.isEmpty { n["k"] = Array(s.prefix(30)) }
    if let s = a[5] as? String, !s.isEmpty { n["i"] = s }
    if CFGetTypeID(a[7]) == AXValueGetTypeID(), CFGetTypeID(a[8]) == AXValueGetTypeID() {      // 位置：提问靠右、回复靠左，用来分清谁说的
      var p = CGPoint.zero, z = CGSize.zero
      if AXValueGetValue(a[7] as! AXValue, .cgPoint, &p), AXValueGetValue(a[8] as! AXValue, .cgSize, &z) { n["x"] = Int(p.x); n["y"] = Int(p.y); n["w"] = Int(z.width) }
    }
    if prune.contains(sub) || role == "AXButton" { return n }
    if let kids = a[6] as? [AXUIElement], !kids.isEmpty { let c = kids.compactMap { dump($0, depth + 1, &left, end, &web) }; if !c.isEmpty { n["c"] = c } }
    return n
  }

  static func window(_ app: NSRunningApplication) throws -> (AXUIElement, AXUIElement) {
    let ax = AXUIElementCreateApplication(app.processIdentifier); AXUIElementSetMessagingTimeout(ax, 3)
    AXUIElementSetAttributeValue(ax, "AXManualAccessibility" as CFString, kCFBooleanTrue)
    guard let w = attr(ax, "AXFocusedWindow") ?? attr(ax, "AXMainWindow") ?? (attr(ax, "AXWindows") as? [AnyObject])?.first else { throw Oops("\(app.localizedName ?? "这个 App") 没有打开的窗口。") }
    return (ax, w as! AXUIElement)
  }

  // 只看窗口里那一页的标题，也就是现在打开的是哪个对话。很轻，可以常看
  static func peek(_ app: NSRunningApplication) throws -> [String: Any] {
    let (_, w) = try window(app); var layer = [w], seen = 0
    while !layer.isEmpty && seen < 200 {
      var next: [AXUIElement] = []
      for e in layer { seen += 1; if attr(e, "AXRole") as? String == "AXWebArea" { return ["title": attr(e, "AXTitle") as? String ?? ""] }; next += attr(e, "AXChildren") as? [AXUIElement] ?? [] }
      layer = next
    }
    return ["title": attr(w, "AXTitle") as? String ?? ""]
  }

  static func read(_ app: NSRunningApplication) throws -> [String: Any] {
    let (ax, e) = try window(app)
    var best: [String: Any]?, size = -1
    // 这两个 App 平时不对外提供文字结构，打开后要等它准备好；读到的节点数稳定了就停
    for i in 0..<8 {
      var left = 30000, web = false
      let t = dump(e, 0, &left, Date().addingTimeInterval(10), &web); let n = 30000 - left
      if let t = t { best = t }
      if web && n > 40 && n == size { break }
      size = n
      if i == 2 && !web { AXUIElementSetAttributeValue(ax, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue) }
      Thread.sleep(forTimeInterval: 0.35)
    }
    guard let tree = best else { throw Oops("没读到窗口里的内容，请再试一次。") }
    return ["app": TARGETS[app.bundleIdentifier ?? ""] ?? "chatgpt", "title": attr(e, "AXTitle") as? String ?? "", "tree": tree]
  }
}

final class Service: NSObject, NSApplicationDelegate {
  private var proc: Process?, input: FileHandle?, buf = Data()
  private let q = DispatchQueue(label: "core"), reading = DispatchQueue(label: "read")
  private var watch = false, count = NSPasteboard.general.changeCount

  func applicationDidFinishLaunching(_ n: Notification) {
    q.async { self.start() }
    Timer.scheduledTimer(withTimeInterval: 0.5, repeats: true) { [weak self] _ in self?.peekCopy() }
  }
  func applicationWillTerminate(_ n: Notification) { proc?.terminationHandler = nil; proc?.terminate() }

  // 面板程序：断了就自己重启
  private func start() {
    let p = Process(), i = Pipe(), o = Pipe()
    p.executableURL = URL(fileURLWithPath: "/bin/sh"); p.arguments = [PROGRAM + "/start.sh", "core", "http", "--native"]
    p.standardInput = i; p.standardOutput = o; p.standardError = FileHandle.nullDevice
    o.fileHandleForReading.readabilityHandler = { [weak self] h in
      let d = h.availableData; if d.isEmpty { h.readabilityHandler = nil; return }
      self?.q.async { self?.feed(d) }
    }
    p.terminationHandler = { [weak self] _ in self?.q.asyncAfter(deadline: .now() + 2) { self?.start() } }
    buf = Data()
    do { try p.run(); proc = p; input = i.fileHandleForWriting } catch { q.asyncAfter(deadline: .now() + 10) { self.start() } }
  }
  private func feed(_ d: Data) {
    buf.append(d)
    while let n = buf.firstIndex(of: 10) {
      let line = buf.subdata(in: buf.startIndex..<n); buf.removeSubrange(buf.startIndex...n)
      if let o = try? JSONSerialization.jsonObject(with: line) as? [String: Any], let id = o["id"] as? Int, let op = o["op"] as? String { handle(id, op, o["p"] as? [String: Any] ?? [:]) }
    }
  }
  private func send(_ o: [String: Any]) { let d = jsonData(o) + Data([10]); q.async { try? self.input?.write(contentsOf: d) } }

  private func handle(_ id: Int, _ op: String, _ d: [String: Any]) {
    func ok(_ o: Any) { send(["id": id, "ok": o]) }
    func err(_ m: String) { send(["id": id, "err": m]) }
    if op == "readWindow" || op == "peek" {
      reading.async {
        do { let a = try self.target(d["app"] as? String ?? "chatgpt"); ok(op == "peek" ? try Reader.peek(a) : try Reader.read(a)) } catch { err((error as? Oops)?.msg ?? "没读到窗口里的内容。") }
      }
      return
    }
    DispatchQueue.main.async {
      switch op {
      case "axStatus": ok(["trusted": AXIsProcessTrusted()])
      case "askAX":
        _ = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary)
        NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")!); ok(true)
      case "copy":
        let pb = NSPasteboard.general; pb.clearContents(); pb.setString(d["html"] as? String ?? "", forType: .html); pb.setString(d["md"] as? String ?? "", forType: .string)
        self.count = pb.changeCount; ok(true)
      case "watch": self.watch = d["on"] as? Bool == true; ok(true)
      case "openFile": self.openFile(d["path"] as? String ?? ""); ok(true)
      case "pickFolder":
        let o = NSOpenPanel(); o.canChooseDirectories = true; o.canChooseFiles = false; o.canCreateDirectories = true; o.prompt = "存到这里"; o.level = .modalPanel
        NSApp.activate(ignoringOtherApps: true)
        o.begin { r in ok(["path": r == .OK ? (o.url?.path ?? "") : ""]) }
      default: err("不认识的操作。")
      }
    }
  }

  private func target(_ which: String) throws -> NSRunningApplication {
    guard AXIsProcessTrusted() else { throw Oops("还没开“辅助功能”权限。") }
    let run = NSWorkspace.shared.runningApplications.filter { TARGETS[$0.bundleIdentifier ?? ""] == which && $0.activationPolicy == .regular }
    guard let app = run.first(where: { $0.isActive }) ?? run.first else { throw Oops("没有打开 \(which == "claude" ? "Claude" : "ChatGPT") 桌面版。") }
    return app
  }

  private func openFile(_ path: String) {
    let url = URL(fileURLWithPath: path); guard FileManager.default.fileExists(atPath: path) else { return }
    var dir = url.deletingLastPathComponent().path, vault = false
    while dir.count > 1 { if FileManager.default.fileExists(atPath: dir + "/.obsidian") { vault = true; break }; dir = (dir as NSString).deletingLastPathComponent }
    var c = URLComponents(string: "obsidian://open")!; c.queryItems = [URLQueryItem(name: "path", value: path)]
    if vault, let u = c.url, NSWorkspace.shared.urlForApplication(toOpen: u) != nil { NSWorkspace.shared.open(u) } else { NSWorkspace.shared.activateFileViewerSelecting([url]) }
  }

  // 只在 ChatGPT、Claude 里复制时才看剪贴板；别的软件里复制一律不读
  private func peekCopy() {
    let pb = NSPasteboard.general; guard pb.changeCount != count else { return }; count = pb.changeCount
    guard watch, let f = NSWorkspace.shared.frontmostApplication, let app = TARGETS[f.bundleIdentifier ?? ""] else { return }
    if pb.types?.contains(NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType")) == true { return }
    guard let t = pb.string(forType: .string), t.count > 1, t.count < 400_000 else { return }
    send(["event": "copied", "text": t, "html": pb.string(forType: .html) ?? "", "app": app])
  }
}

let app = NSApplication.shared, service = Service()
app.delegate = service; app.setActivationPolicy(.accessory); app.run()

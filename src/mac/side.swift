// 随心记 · 侧边栏助手。由 core.py 启动，用的是“随心记”已经开好的辅助功能权限。
// 单独做成一个小程序：以后改它，不用重新开权限（权限认的是 随心记.app 本身）。
// 只对 ChatGPT 桌面版做三件事：
// 0. 面板开着时，读左边对话的文字。
// 1. 侧边栏打开后是一张空白标签页、而且只有这一张时，把它换成随心记。
// 2. 面板盖住了对话时，切回对话读一次，再切回来。
import Cocoa
import ApplicationServices

let SITE = "localhost:7777", ENV = ProcessInfo.processInfo.environment
let TESTPID = pid_t(ENV["BKBJ_SIDE_PID"] ?? "") ?? 0      // 只在测试时用：指定自己造的仿真窗口
let out = DispatchQueue(label: "out")
func send(_ o: [String: Any]) { guard let d = try? JSONSerialization.data(withJSONObject: o) else { return }; out.async { try? FileHandle.standardOutput.write(contentsOf: d + Data([10])) } }
func has(_ s: String, _ p: String) -> Bool { s.range(of: p, options: [.regularExpression, .caseInsensitive]) != nil }
func quiet() -> Double { CGEventSource.secondsSinceLastEventType(.combinedSessionState, eventType: .keyDown) }

final class Side: NSObject, NSApplicationDelegate {
  private let work = DispatchQueue(label: "side"); private var busy = false, auto = true, handled = false, sig: DispatchSourceSignal?
  // 盯位置用的：各段元素、正文区、那一页，都只在 eyes 队列里碰
  private let eyes = DispatchQueue(label: "eyes"); private var gen = 0, marks: [AXUIElement] = [], area: AXUIElement?, sheet: AXUIElement?, tag = 0, name = "", tail = "", at = 0, spot = "", lease = Date.distantPast, looking = false, turn = 0, hops = 0, wide = 0.0, cost = 0.0, hop = Date.distantPast, told = Date.distantPast

  func applicationDidFinishLaunching(_ n: Notification) {
    Timer.scheduledTimer(withTimeInterval: 0.35, repeats: true) { [weak self] _ in
      guard let s = self, s.auto, !s.busy, let a = s.front() else { return }
      s.busy = true; s.work.async { s.look(a); DispatchQueue.main.async { s.busy = false } }
    }
    Thread.detachNewThread {
      while let l = readLine() {
        guard let o = try? JSONSerialization.jsonObject(with: Data(l.utf8)) as? [String: Any], let id = o["id"] as? Int, let op = o["op"] as? String else { continue }
        DispatchQueue.main.async { self.handle(id, op, o) }
      }
      exit(0)      // 主程序退出了，跟着退
    }
    signal(SIGUSR1, SIG_IGN); let g = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: work); g.setEventHandler { [weak self] in self?.shape() }; g.resume(); sig = g
    send(["event": "ready", "trusted": AXIsProcessTrusted()])
  }

  private func front() -> NSRunningApplication? {
    if TESTPID > 0 { return NSRunningApplication(processIdentifier: TESTPID) }
    guard let f = NSWorkspace.shared.frontmostApplication, TARGETS[f.bundleIdentifier ?? ""] == "chatgpt" else { return nil }
    return f
  }

  private func handle(_ id: Int, _ op: String, _ o: [String: Any]) {
    switch op {
    case "auto": auto = o["on"] as? Bool ?? true; send(["id": id, "ok": true])
    case "state": send(["id": id, "ok": ["front": front() != nil, "quiet": quiet(), "trusted": AXIsProcessTrusted()]])
    case "track":       // 整页读完，挑出要盯的那些段落
      let g = o["gen"] as? Int ?? -1, ids = o["els"] as? [Int] ?? [], box = o["box"] as? Int ?? -1
      work.async {
        guard g == self.gen, box >= 0, box < seen.count, let p = seen.first else { return }
        let m = ids.compactMap { $0 >= 0 && $0 < seen.count ? seen[$0] : nil }, b = seen[box]; guard m.count == ids.count else { return }
        self.eyes.async { self.marks = m; self.area = b; self.sheet = p; self.tag = g; self.name = self.str(p, "AXTitle"); self.tail = self.end(); self.at = 0; self.spot = ""; self.turn = 0; self.stare() }
      }
    case "watch": eyes.async { self.lease = Date().addingTimeInterval(9); self.stare() }
    case "read":
      guard let a = chatgpt() else { return send(["id": id, "err": "没有打开 ChatGPT 桌面版。"]) }
      work.async { do { send(["id": id, "ok": try self.read(a)]) } catch { send(["id": id, "err": (error as? Oops)?.msg ?? "没读到。"]) } }
    case "flip":
      guard let a = front() else { return send(["id": id, "err": "ChatGPT 不在最前面。"]) }
      guard quiet() > 1.2 else { return send(["id": id, "err": "正在打字，先不切换。"]) }
      work.async { do { send(["id": id, "ok": try self.flip(a)]) } catch { send(["id": id, "err": (error as? Oops)?.msg ?? "没读到。"]) } }
    default: send(["id": id, "err": "不认识的操作。"])
    }
  }

  private func str(_ e: AXUIElement, _ n: String) -> String { Reader.attr(e, n) as? String ?? "" }

  // ── 读左边的对话 ──
  private func chatgpt() -> NSRunningApplication? {
    if TESTPID > 0 { return NSRunningApplication(processIdentifier: TESTPID) }
    return NSWorkspace.shared.runningApplications.first { TARGETS[$0.bundleIdentifier ?? ""] == "chatgpt" && $0.activationPolicy == .regular }
  }
  // ChatGPT 平时不对外露出文字结构。26.1218.102019 起只认 AXEnhancedUserInterface，原来的 AXManualAccessibility 回“不支持”；两个都设，老版本也能用
  @discardableResult private func wake(_ ax: AXUIElement) -> Bool {
    if (Reader.attr(ax, "AXEnhancedUserInterface") as? NSNumber)?.boolValue == true { return true }
    AXUIElementSetAttributeValue(ax, "AXManualAccessibility" as CFString, kCFBooleanTrue); AXUIElementSetAttributeValue(ax, "AXEnhancedUserInterface" as CFString, kCFBooleanTrue); return false
  }
  // 窗口里可能还开着别的网页（包括面板自己），要的是 ChatGPT 自己那一页
  private func page(_ w: AXUIElement) -> AXUIElement? {
    var layer = [w], seen = 0, spare: AXUIElement?
    while !layer.isEmpty && seen < 400 {
      var next: [AXUIElement] = []
      for e in layer {
        seen += 1
        if str(e, "AXRole") == "AXWebArea" {
          let u = (Reader.attr(e, "AXURL") as? URL)?.scheme?.lowercased() ?? ""
          if !["http", "https", "file", "about", "data"].contains(u) { return e }
          if spare == nil && str(e, "AXTitle") != "随心记" { spare = e }
          continue
        }
        next += Reader.attr(e, "AXChildren") as? [AXUIElement] ?? []
      }
      layer = next
    }
    return spare
  }
  // 面板开着时一直盯：左边滚动了，报“最上面是第几段、离上沿多远”；换了对话或有新内容，报“变了”，由主程序再整页读一次
  private func stare() {
    if looking || marks.isEmpty || Date() > lease { return }; looking = true
    let t0 = Date(), moved = glance(), t1 = Date(); looking = false
    if moved { if hops > 0 { wide = max(wide, t1.timeIntervalSince(hop)) }; hops += 1; hop = t1; cost = max(cost, t1.timeIntervalSince(t0)) }
    else if hops > 0, t1.timeIntervalSince(hop) > 0.8 {      // 一次滚动结束，记下跟得快不快，只有数字
      if hops >= 5, t1.timeIntervalSince(told) > 15 { told = t1; send(["event": "stat", "why": "滚动一次，更新 \(hops) 回，最长隔 \(Int(wide * 1000)) 毫秒，每回最多查 \(Int(cost * 1000)) 毫秒"]) }
      hops = 0; wide = 0; cost = 0
    }
    eyes.asyncAfter(deadline: .now() + max(0.02, (moved ? 0.04 : 0.09) - Date().timeIntervalSince(t0))) { self.stare() }
  }
  private func box(_ e: AXUIElement) -> CGRect? {
    guard let p = Reader.attr(e, "AXPosition"), let s = Reader.attr(e, "AXSize") else { return nil }
    var o = CGPoint.zero, z = CGSize.zero; AXValueGetValue(p as! AXValue, .cgPoint, &o); AXValueGetValue(s as! AXValue, .cgSize, &z); return CGRect(origin: o, size: z)
  }
  private func y(_ i: Int) -> CGFloat? { guard let p = Reader.attr(marks[i], "AXPosition") else { return nil }; var o = CGPoint.zero; AXValueGetValue(p as! AXValue, .cgPoint, &o); return o.y }
  private func end() -> String {      // 最后一段的字数，和它外面几层各有几个孩子：左边正在写的时候，这些会变
    guard let l = marks.last else { return "" }; var s = "", n = 0
    func count(_ e: AXUIElement, _ d: Int) -> Int { n += 1; if n > 60 || d > 6 { return 0 }; let v = (Reader.attr(e, "AXValue") as? String)?.count ?? 0; return (Reader.attr(e, "AXChildren") as? [AXUIElement] ?? []).reduce(v) { $0 + count($1, d + 1) } }
    s = "\(count(l, 0))"; var e = l
    for _ in 0..<7 { guard let p = Reader.attr(e, "AXParent") else { break }; e = p as! AXUIElement; if let a = area, CFEqual(e, a) { break }; var c: CFIndex = 0; AXUIElementGetAttributeValueCount(e, "AXChildren" as CFString, &c); s += ",\(c)" }
    return s
  }
  private func dirty() -> Bool { marks = []; send(["event": "dirty", "gen": tag]); return false }
  private func glance() -> Bool {
    guard let p = sheet, let a = area, let r = box(a) else { return dirty() }
    if str(p, "AXTitle") != name { return dirty() }
    turn += 1; if turn % 4 == 0 { let n = end(); if n != tail { tail = n; send(["event": "dirty", "gen": tag]) } }      // 正在写新内容：报一声，位置接着盯
    let up = r.minY + 2; var lo = 0, hi = marks.count      // 滚出去的段落都贴在上沿，所以高度只增不减，可以对半找
    if at < marks.count, let v = y(at), v > up, at == 0 || (y(at - 1) ?? up + 1) <= up { lo = at; hi = at }
    while lo < hi { let m = (lo + hi) / 2; guard let v = y(m) else { return dirty() }; if v > up { hi = m } else { lo = m + 1 } }
    let i = min(lo, marks.count - 1); guard let v = y(i) else { return dirty() }
    let dy = Int(max(0, min(v, r.maxY) - r.minY)), now = "\(i),\(dy)"; at = i
    if now == spot { return false }; spot = now; send(["event": "pos", "gen": tag, "i": i, "dy": dy, "h": Int(r.height)]); return true
  }
  private func read(_ a: NSRunningApplication, _ secs: Double = 4) throws -> [String: Any] {
    let t0 = Date(), end = t0.addingTimeInterval(secs), (ax, w) = try Reader.window(a); wake(ax); AXUIElementSetMessagingTimeout(ax, 2)
    var fresh = false, size = -1, best: [String: Any]?, title = ""
    while true {
      if let p = page(w) {
        seen = []; gen += 1; var left = 30000, web = false; let t = Reader.dump(p, 0, &left, Date().addingTimeInterval(3), &web), n = 30000 - left
        if let t = t { best = t; title = str(p, "AXTitle") }
        if best != nil && (!fresh || (n > 40 && n == size)) { break }      // 刚叫醒时正文是一点点铺出来的，两次一样多才算好
        size = n
      } else { fresh = true }
      if Date() > end { break }; Thread.sleep(forTimeInterval: 0.25)
    }
    guard let tree = best else { throw Oops("ChatGPT 窗口还没准备好。") }
    return ["app": "chatgpt", "title": title, "tree": tree, "gen": gen, "woke": fresh ? Date().timeIntervalSince(t0) : 0]
  }

  // ── 排查用：ChatGPT 改版后读不到时，收到信号就把窗口结构写进 窗口结构.json。只有类型、位置和字数，没有正文 ──
  private func shape() {
    guard let a = NSWorkspace.shared.runningApplications.first(where: { TARGETS[$0.bundleIdentifier ?? ""] == "chatgpt" && $0.activationPolicy == .regular }), let home = ENV["BKBJ_ROOT"] else { return }
    let ax = AXUIElementCreateApplication(a.processIdentifier); AXUIElementSetMessagingTimeout(ax, 3); var log: [String] = [], last: [String: Any]?
    func strip(_ n: [String: Any]) -> [String: Any] {
      var o = n; for k in ["v", "t"] { if let s = o[k] as? String { o[k] = "字\(s.count)" } }
      if let c = o["c"] as? [[String: Any]] { o["c"] = c.map(strip) }; return o
    }
    log.append("开关 \(wake(ax) ? "本来开着" : "刚打开")")
    for i in 0..<8 {
      let t0 = Date(); guard let (_, w) = try? Reader.window(a) else { log.append("没有窗口"); break }
      seen = []; gen += 1; var left = 30000, web = false; last = Reader.dump(w, 0, &left, Date().addingTimeInterval(10), &web)
      log.append("第\(i)次 节点\(30000 - left) 网页\(web) \(String(format: "%.2f", Date().timeIntervalSince(t0)))秒 标题字\(((try? Reader.peek(a))?["title"] as? String ?? "").count)"); Thread.sleep(forTimeInterval: 0.35)
    }
    if let d = try? JSONSerialization.data(withJSONObject: ["log": log, "tree": last.map(strip) ?? [:]]) { try? d.write(to: URL(fileURLWithPath: home + "/窗口结构.json")) }
  }

  // ── 空白标签页 → 随心记 ──
  private func blank(_ e: AXUIElement) -> Bool {       // 光标正停在新标签页的“搜索文件或输入 URL”里
    let r = str(e, "AXRole"); guard r == "AXComboBox" || r == "AXTextField" else { return false }
    let t = ["AXPlaceholderValue", "AXDescription", "AXTitle"].map { str(e, $0) }.joined(separator: " ")
    return has(t, "文件|檔案|files") && has(t, "URL|网址|網址")
  }

  private func tabs(_ e: AXUIElement) -> [String] {       // 侧边栏里各张标签页的名字
    var top = e, web: AXUIElement?
    for _ in 0..<120 { guard let p = Reader.attr(top, "AXParent") else { break }; top = p as! AXUIElement; let r = str(top, "AXRole"); if r == "AXWebArea" { web = top }; if r == "AXWindow" { break } }
    var layer = [web ?? top], seen = 0, n: [String] = []
    while !layer.isEmpty && seen < 6000 {
      var next: [AXUIElement] = []
      for x in layer {
        seen += 1; let s = str(x, "AXSubrole")
        if s == "AXTabButton" { n.append(str(x, "AXTitle") + " " + str(x, "AXDescription")); continue }
        if Reader.prune.contains(s) && s != "AXLandmarkBanner" && s != "AXLandmarkComplementary" { continue }
        next += Reader.attr(x, "AXChildren") as? [AXUIElement] ?? []
      }
      layer = next
    }
    return n
  }

  private func look(_ a: NSRunningApplication) {
    guard AXIsProcessTrusted() else { return }
    let pid = a.processIdentifier, ax = AXUIElementCreateApplication(pid); AXUIElementSetMessagingTimeout(ax, 1)
    wake(ax)
    guard let f = Reader.attr(ax, "AXFocusedUIElement") else { handled = false; return }
    let e = f as! AXUIElement
    guard blank(e) else { handled = false; return }
    if handled { return }; handled = true       // 每张空白页只管一次，不跟人抢
    guard str(e, "AXValue").isEmpty else { return send(["event": "skip", "why": "已经在输入"]) }
    let n = tabs(e); guard !n.isEmpty else { return send(["event": "skip", "why": "没认出标签页"]) }
    guard !n.contains(where: { $0.contains("随心记") || $0.contains(SITE) }) else { return send(["event": "skip", "why": "随心记已经开着"]) }       // 已经开着，新开的那张就是要看别的
    guard str(e, "AXValue").isEmpty, AXUIElementSetAttributeValue(e, "AXValue" as CFString, SITE as CFString) == .success else { return send(["event": "skip", "why": "没能填入"]) }
    let end = Date().addingTimeInterval(1.5); while str(e, "AXValue") != SITE && Date() < end { Thread.sleep(forTimeInterval: 0.05) }
    Thread.sleep(forTimeInterval: 0.18)
    guard str(e, "AXValue") == SITE, front()?.processIdentifier == pid else { return send(["event": "skip", "why": "填入后又变了"]) }
    for down in [true, false] { CGEvent(keyboardEventSource: nil, virtualKey: 36, keyDown: down)?.postToPid(pid) }
    send(["event": "opened"])
  }

  // ── 切回对话读一次 ──
  private func toggle(_ ax: AXUIElement) -> AXUIElement? {       // 菜单里的 ⌥⌘B：在对话和标签页之间切换
    guard let bar = Reader.attr(ax, "AXMenuBar") else { return nil }
    for top in Reader.attr(bar as! AXUIElement, "AXChildren") as? [AXUIElement] ?? [] {
      for m in Reader.attr(top, "AXChildren") as? [AXUIElement] ?? [] { for i in Reader.attr(m, "AXChildren") as? [AXUIElement] ?? [] {
        if str(i, "AXMenuItemCmdChar").uppercased() == "B", (Reader.attr(i, "AXMenuItemCmdModifiers") as? Int) == 2 { return i }
      } }
    }
    return nil
  }
  private func flip(_ a: NSRunningApplication) throws -> [String: Any] {
    let (ax, _) = try Reader.window(a); wake(ax); guard let item = toggle(ax) else { throw Oops("没找到切换对话的菜单。") }
    guard AXUIElementPerformAction(item, "AXPress" as CFString) == .success else { throw Oops("没能切回对话。") }
    defer { _ = AXUIElementPerformAction(item, "AXPress" as CFString) }
    Thread.sleep(forTimeInterval: 0.25); var last = -1, best: [String: Any] = [:]; let end = Date().addingTimeInterval(2.5)
    while Date() < end {
      best = try read(a, 1.5); let n = (try? JSONSerialization.data(withJSONObject: best["tree"] ?? [:]).count) ?? 0
      if n == last { break }; last = n; Thread.sleep(forTimeInterval: 0.2)
    }
    return best
  }
}

let app = NSApplication.shared, side = Side()
app.delegate = side; app.setActivationPolicy(.prohibited); app.run()

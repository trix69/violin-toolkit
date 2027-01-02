import UIKit
import WebKit
import PDFKit
import AVFoundation
import UniformTypeIdentifiers
import StoreKit

/// Violin Toolkit, offline: the whole app is the bundled web/index.html (the standalone build),
/// opened from the app bundle, so it needs no network and no website.
final class WebViewController: UIViewController, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, UIDocumentPickerDelegate {
    private var web: WKWebView!
    private var shopUpdates: Task<Void, Never>?   /* the full version: purchases approved later (Ask to Buy) or made on another device */
    /* upright everywhere except the MIDI player (Trix); full screen there turns the screen sideways */
    private var mayTurn = false, sideways = false
    /* iPad: any way round, never forced (the page lays itself out for the window, like the website on an iPad) */
    private var pad: Bool { UIDevice.current.userInterfaceIdiom == .pad }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask {
        pad ? .all : sideways ? .landscape : mayTurn ? .allButUpsideDown : .portrait
    }
    override var shouldAutorotate: Bool { true }

    /* messages from the page: {rotate: Bool} (the MIDI player opened / closed), {landscape: Bool} (its full screen) */
    func userContentController(_ uc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let m = message.body as? [String: Any] else { return }
        if m["pick"] as? Bool == true { pickScore(); return }
        if let w = m["shop"] as? String { shop(w); return }   /* the full version (src/shop.js): state | buy | restore */
        if let id = m["storeVersion"] as? String { storeVersion(id); return }
        if m["review"] as? Bool == true {   /* Apple's rating prompt (the page asks after 10, 20, 40, 80, 160 days of use); iOS decides whether it shows */
            if let scene = view.window?.windowScene { AppStore.requestReview(in: scene) }
            return
        }
        if m["tick"] as? Bool == true { tickFeedback.selectionChanged(); tickFeedback.prepare(); return }   /* the metronome dial: one tick per BPM */
        if let title = m["print"] as? String { sharePDF((m["name"] as? String) ?? title, m["pages"] as? Int ?? 1); return }   /* name: the piece and its part, the saved file's name */
        if let r = m["rotate"] as? Bool { mayTurn = r }
        if let l = m["landscape"] as? Bool { sideways = l }
        if pad { return }
        if #available(iOS 16.0, *) {
            setNeedsUpdateOfSupportedInterfaceOrientations()
            if let scene = view.window?.windowScene {
                if sideways { scene.requestGeometryUpdate(.iOS(interfaceOrientations: .landscape)) { _ in } }
                else if !mayTurn { scene.requestGeometryUpdate(.iOS(interfaceOrientations: .portrait)) { _ in } }   /* left the player: back upright */
            }
        }
    }
    /* Check for updates (Trix): the version the App Store offers now, from Apple's lookup service (the page cannot
       read it: no CORS). &t= changes every 10 minutes: Apple's CDN kept the plain address ~12 h after 1.58 was approved. The answer goes back as VTStoreVersion('1.56'), or '' when the lookup failed. */
    private func storeVersion(_ id: String) {
        let reply: (String) -> Void = { v in
            DispatchQueue.main.async { self.web.callAsyncJavaScript("window.VTStoreVersion && window.VTStoreVersion(v)", arguments: ["v": v], in: nil, in: .page) { _ in } }
        }
        guard id.allSatisfy(\.isNumber), !id.isEmpty, let url = URL(string: "https://itunes.apple.com/lookup?id=" + id + "&t=" + String(Int(Date().timeIntervalSince1970 / 600))) else { reply(""); return }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        URLSession.shared.dataTask(with: req) { data, _, _ in
            guard let data = data, let o = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let r = (o["results"] as? [[String: Any]])?.first, let v = r["version"] as? String else { reply(""); return }
            reply(v)
        }.resume()
    }
    /* MIDI player Import (Trix): a picker that offers only MIDI, MusicXML and LilyPond files (.mid .midi .musicxml .xml
       .mxl .ly .ily .lyi .ly.in .zip); .mxl / .musicxml / .ly (.ily .lyi) / .in are declared in Info.plist
       (UTImportedTypeDeclarations) so iOS knows them; the page reads LilyPond itself (src/ly.js) */
    private func scoreTypes() -> [UTType] {
        var types: [UTType] = [.midi, .xml, .zip]
        for e in ["mid", "midi", "mxl", "musicxml", "xml", "ly", "ily", "lyi", "in", "zip"] { if let t = UTType(filenameExtension: e), !types.contains(t) { types.append(t) } }
        return types
    }
    private func pickScore() {
        let types = scoreTypes()
        let p = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
        p.delegate = self
        p.allowsMultipleSelection = false
        present(p, animated: true)
    }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let u = urls.first, let data = try? Data(contentsOf: u) else { return }
        let name = u.lastPathComponent
        web.callAsyncJavaScript("window.VTImport && window.VTImport(n, b)", arguments: ["n": name, "b": data.base64EncodedString()], in: nil, in: .page) { _ in }
    }

    /* Fingerings (Trix): the page shows only its A4 pages, each 595 x 842 points, one under the other
       (html.fg-shot); each is captured as a vector PDF page (WKWebView.createPDF) and the pages are joined, so the
       PDF is exactly the preview. iOS's print engine was not used: it split every page in two. The PDF goes to the
       share sheet; the page is told when it closes, to show its normal layout again. */
    private let pageW: CGFloat = 595.28, pageH: CGFloat = 841.89
    private func sharePDF(_ title: String, _ n: Int) {
        web.scrollView.setContentOffset(.zero, animated: false)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.shot(0, max(1, n), title, PDFDocument()) }
    }
    private func shot(_ i: Int, _ n: Int, _ title: String, _ doc: PDFDocument) {
        if i >= n { finishPDF(doc, title); return }
        let c = WKPDFConfiguration()
        c.rect = CGRect(x: 0, y: CGFloat(i) * pageH, width: pageW, height: pageH)
        web.createPDF(configuration: c) { [weak self] r in
            guard let self = self else { return }
            if case .success(let d) = r, let one = PDFDocument(data: d), let pg = one.page(at: 0) { doc.insert(pg, at: doc.pageCount) }
            self.shot(i + 1, n, title, doc)
        }
    }
    private func finishPDF(_ doc: PDFDocument, _ title: String) {
        let back = "window.APP && APP.fgPrinted && APP.fgPrinted()"
        #if DEBUG
        print("VT pdf pages", doc.pageCount)
        if let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first { doc.write(to: docs.appendingPathComponent("last-fingerings.pdf")) }   /* test copy */
        #endif
        doc.documentAttributes = [PDFDocumentAttribute.titleAttribute: title, PDFDocumentAttribute.creatorAttribute: "Violin Toolkit"]
        /* the file is named after the piece (Trix): the page's name, cleaned again here (no path separators or characters a
           file system refuses, at most 80 characters) */
        var name = title.replacingOccurrences(of: "[\\\\/:*?\"<>|]", with: " ", options: .regularExpression)
            .replacingOccurrences(of: "\\s+", with: " ", options: .regularExpression).trimmingCharacters(in: .whitespaces)
        if name.count > 80 { name = String(name.prefix(80)).trimmingCharacters(in: .whitespaces) }
        let url = FileManager.default.temporaryDirectory.appendingPathComponent((name.isEmpty ? "Violin part" : name) + ".pdf")
        try? FileManager.default.removeItem(at: url)
        guard doc.pageCount > 0, doc.write(to: url) else { web.evaluateJavaScript(back, completionHandler: nil); return }
        web.evaluateJavaScript(back, completionHandler: nil)   /* the normal layout again under the share sheet */
        let share = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        share.completionWithItemsHandler = { _, _, _, _ in try? FileManager.default.removeItem(at: url) }   /* the temporary copy goes when the sheet closes */
        if let pop = share.popoverPresentationController { pop.sourceView = view; pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1) }   /* iPad */
        present(share, animated: true)
    }

    private let bg = UIColor { $0.userInterfaceStyle == .dark
        ? UIColor(red: 0x16 / 255.0, green: 0x20 / 255.0, blue: 0x1B / 255.0, alpha: 1)
        : UIColor(red: 0xED / 255.0, green: 0xEF / 255.0, blue: 0xEC / 255.0, alpha: 1) }

    override func loadView() {
        let cfg = WKWebViewConfiguration()
        cfg.allowsInlineMediaPlayback = true
        cfg.mediaTypesRequiringUserActionForPlayback = []
        cfg.websiteDataStore = .default()          /* settings, practice time and imported MIDIs persist */
        /* tells the page it is the iPhone app: no Use offline guide, and Check for updates only reports a newer version */
        cfg.userContentController.add(self, name: "vt")
        cfg.userContentController.addUserScript(WKUserScript(source: "window.VTiOSApp = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = bg
        web.scrollView.backgroundColor = bg
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsBackForwardNavigationGestures = false
        #if DEBUG
        if #available(iOS 16.4, *) { web.isInspectable = true }
        #endif
        /* like the installed web app: the page starts below the status bar; sides and bottom are full screen
           and padded by the page itself (env(safe-area-inset-*)) */
        let root = UIView()
        root.backgroundColor = bg
        web.translatesAutoresizingMaskIntoConstraints = false
        root.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: root.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: root.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: root.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: root.bottomAnchor),
        ])
        view = root
    }

    /* a link from outside (universal link, Smart App Banner): only its #part is used (#tuner, #t=cs, #zh), on the
       bundled page; the page starts again with it, like opening the link on the website. No #part: just come to the front. */
    private var pendingHash: String?, pageReady = false
    private let tickFeedback = UISelectionFeedbackGenerator()
    func openLink(_ url: URL) {
        guard let f = url.fragment, !f.isEmpty, f.count <= 200 else { return }
        guard isViewLoaded, let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") else { pendingHash = f; return }
        let target = page.absoluteString + "#" + f
        if !pageReady {   /* still starting (opened by the link): start the load again with its #part */
            if let u = URL(string: target) { web.loadFileURL(u, allowingReadAccessTo: page.deletingLastPathComponent()) }
            return
        }
        web.callAsyncJavaScript("location.replace(u); location.reload();", arguments: ["u": target], in: nil, in: .page) { _ in }
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        guard let page = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") else { return }
        var start = page
        if let f = pendingHash, let u = URL(string: page.absoluteString + "#" + f) { start = u; pendingHash = nil }   /* opened by a link */
        #if DEBUG
        if CommandLine.arguments.contains("-types") { NSLog("VT types %@", scoreTypes().map { $0.identifier + "(" + ($0.isDynamic ? "dyn" : "ok") + ")" }.joined(separator: " ")) }   /* test hook */
        if let i = CommandLine.arguments.firstIndex(of: "-hash"), i + 1 < CommandLine.arguments.count,
           let u = URL(string: page.absoluteString + "#" + CommandLine.arguments[i + 1]) { start = u }   /* test hook: open a tool directly */
        #endif
        /* fully offline (Trix, 2026-12-23, China mainland ICP exemption): WebKit blocks every http/https load the page
           might start (fetch, images, scripts, styles), so nothing reaches the internet; the page is a file in the app.
           Only the App Store lookup (Apple's server, Swift above) goes out. Outside links the user taps still open in
           Safari (decidePolicyFor, before any load). The page loads once the rule is in place */
        let rules = #"[{"trigger":{"url-filter":"^https?://"},"action":{"type":"block"}},{"trigger":{"url-filter":"^wss?://"},"action":{"type":"block"}}]"#   /* WebKit's rule regex has no | */
        WKContentRuleListStore.default().compileContentRuleList(forIdentifier: "vt-offline", encodedContentRuleList: rules) { [weak self] list, err in
            guard let self = self else { return }
            if let list = list { self.web.configuration.userContentController.add(list) } else { NSLog("VT offline rule failed: %@", String(describing: err)) }
            self.web.loadFileURL(start, allowingReadAccessTo: page.deletingLastPathComponent())
        }
        #if DEBUG
        if let i = CommandLine.arguments.firstIndex(of: "-link"), i + 1 < CommandLine.arguments.count, let u = URL(string: CommandLine.arguments[i + 1]) {   /* test hook: a link arriving at start (0 s) and again later (6 s) */
            openLink(u)
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { if let j = CommandLine.arguments.firstIndex(of: "-link2"), let u2 = URL(string: CommandLine.arguments[j + 1]) { self.openLink(u2) } }
        }
        #endif
    }

    /* the microphone: iOS asks once (NSMicrophoneUsageDescription); the page is not asked a second time */
    @available(iOS 15.0, *)
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(type == .microphone ? .grant : .deny)
    }

    /* outside links (support page, GitHub) open in Safari */
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let url = action.request.url, let s = url.scheme?.lowercased(), s != "file", s != "about", s != "blob", s != "data" {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme != "file" { UIApplication.shared.open(url) }
        return nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        pageReady = true
        #if DEBUG
        if let i = CommandLine.arguments.firstIndex(of: "-js"), i + 1 < CommandLine.arguments.count {   /* test hook: run a script, log its result */
            webView.callAsyncJavaScript(CommandLine.arguments[i + 1], arguments: [:], in: nil, in: .page) { r in NSLog("VT js: %@", String(describing: r)) }
        }
        if CommandLine.arguments.contains("-micprobe") {   /* test hook: does getUserMedia work in this page? */
            webView.callAsyncJavaScript("try { const s = await navigator.mediaDevices.getUserMedia({audio: true}); s.getTracks().forEach(t => t.stop()); return 'ok ' + location.protocol; } catch (e) { return 'err ' + e.name + ' ' + e.message + ' ' + location.protocol; }", arguments: [:], in: nil, in: .page) { r in NSLog("VT micprobe: %@", String(describing: r)) }
        }
        webView.evaluateJavaScript("document.title + ' | ' + document.body.children.length + ' | secure=' + window.isSecureContext + ' | md=' + !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)") { r, e in NSLog("VT loaded: %@ %@", String(describing: r), String(describing: e)) }
        #endif
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { NSLog("VT didFail: %@", error.localizedDescription) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { NSLog("VT didFailProvisional: %@", error.localizedDescription) }

    /* if iOS ends the web content process (memory), reload rather than show a blank screen */
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    override var preferredStatusBarStyle: UIStatusBarStyle { .default }
}

// MARK: - The full version (Trix, 2027-01-03; src/shop.js)
/* One non-consumable in-app purchase opens every built-in song. StoreKit 2 checks it on the phone (Apple-signed, no server).
   Anyone whose first download of the app was a build before the first locked one keeps everything (AppTransaction). */
extension WebViewController {
    static let fullID = "full_version"
    static let firstLockedBuild = 174   /* 1.70 is build 173; every 1.71 build is later. App Store builds carry the Xcode Cloud build number */

    func shop(_ what: String) {
        if shopUpdates == nil {
            shopUpdates = Task { [weak self] in
                for await r in Transaction.updates {
                    if case .verified(let t) = r { await t.finish() }
                    await self?.shopState(done: false)
                }
            }
        }
        Task { @MainActor in
            switch what {
            case "buy": await shopBuy()
            case "restore":
                do { try await AppStore.sync() } catch { await shopState(done: true, error: "cancelled"); return }
                await shopState(done: true, none: true)
            default: await shopState(done: false)
            }
        }
    }

    @MainActor func shopBuy() async {
        guard let p = try? await Product.products(for: [Self.fullID]).first else { await shopState(done: true, error: "unavailable"); return }
        do {
            switch try await p.purchase() {
            case .success(let v):
                if case .verified(let t) = v { await t.finish(); await shopState(done: true) }
                else { await shopState(done: true, error: "failed") }
            case .pending: await shopState(done: true, error: "pending")
            case .userCancelled: await shopState(done: true, error: "cancelled")
            @unknown default: await shopState(done: true, error: "failed")
            }
        } catch { await shopState(done: true, error: "failed") }
    }

    /* tells the page: owned (sure when the App Store answered), early, the price in this country's money */
    @MainActor func shopState(done: Bool, error: String? = nil, none: Bool = false) async {
        var owned = false
        for await r in Transaction.currentEntitlements {
            if case .verified(let t) = r, t.productID == Self.fullID, t.revocationDate == nil { owned = true }
        }
        var early = false
        if let r = try? await AppTransaction.shared, case .verified(let a) = r, let b = Int(a.originalAppVersion), b < Self.firstLockedBuild { early = true }
        let product = try? await Product.products(for: [Self.fullID]).first
        var a: [String: Any] = ["owned": owned, "early": early, "sure": product != nil, "done": done]
        if let p = product { a["price"] = p.displayPrice }
        if let e = error { a["error"] = e } else if none && !owned { a["error"] = "none" }
        guard let d = try? JSONSerialization.data(withJSONObject: a), let j = String(data: d, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.VTShopAnswer && VTShopAnswer(" + j + ")", completionHandler: nil)
    }
}

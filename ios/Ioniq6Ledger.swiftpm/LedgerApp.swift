import SwiftUI
import UIKit
import WebKit

// 아이오닉6 차계부: 앱 안에 넣은 Web/index.html을 WKWebView로 보여준다.
// 기록은 웹 화면과 같은 방식(localStorage 'ioniq6-ledger')으로 이 앱 안에 저장된다.
@main
struct LedgerApp: App {
    var body: some Scene {
        WindowGroup {
            LedgerWebView()
                .ignoresSafeArea()   // 상단·하단 여백은 웹 화면의 safe-area CSS가 처리
        }
    }
}

struct LedgerWebView: UIViewRepresentable {
    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()   // 앱을 지우기 전까지 기록 유지
        // 웹 화면의 '백업 파일 저장' → 앱의 공유 창('파일에 저장')
        config.userContentController.add(context.coordinator, name: "ioniq6Backup")

        let web = WKWebView(frame: .zero, configuration: config)
        web.isOpaque = false
        web.backgroundColor = .systemGroupedBackground
        web.scrollView.backgroundColor = .systemGroupedBackground
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsBackForwardNavigationGestures = false
        web.navigationDelegate = context.coordinator
        context.coordinator.webView = web

        if let dir = Coordinator.webDirectory() {
            web.loadFileURL(dir.appendingPathComponent("index.html"), allowingReadAccessTo: dir)
        } else {
            web.loadHTMLString("<p style='font:20px -apple-system;padding:40px'>Web/index.html을 찾지 못했어요.</p>", baseURL: nil)
        }
        return web
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        weak var webView: WKWebView?

        static func webDirectory() -> URL? {
            for bundle in [Bundle.main, Bundle.module] {
                if let url = bundle.url(forResource: "Web", withExtension: nil) { return url }
            }
            return nil
        }

        // 앱 안 파일만 연다. 다른 주소는 Safari로 넘긴다.
        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
            if url.isFileURL || url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" {
                decisionHandler(.allow)
            } else {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
            }
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "ioniq6Backup",
                  let body = message.body as? [String: Any],
                  let text = body["text"] as? String else { return }
            var name = (body["name"] as? String) ?? "ioniq6-ledger.json"
            name = name.replacingOccurrences(of: "/", with: "-")
            let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
            do {
                try text.write(to: url, atomically: true, encoding: .utf8)
            } catch {
                return
            }
            let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
            if let pop = sheet.popoverPresentationController, let view = webView {   // iPad
                pop.sourceView = view
                pop.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
                pop.permittedArrowDirections = []
            }
            Self.topViewController()?.present(sheet, animated: true)
        }

        static func topViewController() -> UIViewController? {
            let root = UIApplication.shared.connectedScenes
                .compactMap { $0 as? UIWindowScene }
                .flatMap { $0.windows }
                .first { $0.isKeyWindow }?.rootViewController
            var top = root
            while let next = top?.presentedViewController { top = next }
            return top
        }
    }
}

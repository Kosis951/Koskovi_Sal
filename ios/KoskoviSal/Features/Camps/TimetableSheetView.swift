import SwiftUI
import WebKit

// The published timetable as it is in the PDF (camp-sheet-page.ts on the web):
// a page that shows the chosen day and makes the lessons found stand out.
struct TimetableSheetView: UIViewRepresentable {
    let html: String
    // A day's key, or "all".
    let day: String
    let query: String

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView()
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .white
        view.scrollView.contentInsetAdjustmentBehavior = .never
        // Up and down scrolls the screen around it.
        view.scrollView.alwaysBounceVertical = false
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        let coordinator = context.coordinator
        let isSame = coordinator.day == day && coordinator.query == query
        coordinator.day = day
        coordinator.query = query

        if coordinator.html != html {
            coordinator.html = html
            coordinator.isReady = false
            view.loadHTMLString(html, baseURL: nil)
        } else if !isSame {
            coordinator.show(in: view)
        }
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var html = ""
        var day = "all"
        var query = ""
        var isReady = false

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            isReady = true
            show(in: webView)
        }

        func show(in view: WKWebView) {
            guard isReady else { return }
            view.callAsyncJavaScript(
                "showTimetable(day, query)",
                arguments: ["day": day, "query": query],
                in: nil,
                in: .page,
                completionHandler: nil
            )
        }
    }
}

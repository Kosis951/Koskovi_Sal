import SwiftUI
import WebKit

// One day of the timetable as a page in the club's colours; the web draws it,
// so it looks the same everywhere.
struct CampDaySheet: Decodable, Identifiable {
    let date: String
    let height: Double
    // The days on it, when there are more.
    var label: String? = nil
    let svg: String
    let width: Double

    var id: String { date }
}

struct CampDaySheets: Identifiable {
    let id = UUID()
    let sheets: [CampDaySheet]
    // The same days with only "Lekce" instead of the names; an older web does
    // not have them.
    let nameless: [CampDaySheet]
    let title: String
}

// Rozpis k tisku: all the days in one PDF, a page for each, or only one of
// them, to print, send or keep.
struct CampPlanSheetView: View {
    let sheets: CampDaySheets
    // Empty: all the days.
    @State private var date = ""
    @State private var isNameless = false
    @Environment(\.dismiss) private var dismiss
    @State private var pdf: URL?
    @State private var picture: URL?

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                if sheets.sheets.count > 1 {
                    MenuField(
                        label: "Den",
                        options: [("", "Všechny dny")] + sheets.sheets.map { ($0.date, $0.label ?? Dates.shortDay($0.date)) },
                        selection: $date
                    )
                }
                if !sheets.nameless.isEmpty {
                    Toggle("Bez jmen", isOn: $isNameless).tint(Theme.accent)
                }
                SheetPreview(html: html) { data in keep(data) }
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Theme.line, lineWidth: 1))
                if let pdf {
                    ShareLink(item: pdf) { Label("Vytisknout nebo poslat PDF", systemImage: "printer") }
                        .buttonStyle(SecondaryButtonStyle())
                    if let picture {
                        ShareLink(item: picture) { Label("Poslat jako obrázek", systemImage: "photo") }
                            .buttonStyle(SecondaryButtonStyle())
                    }
                } else {
                    ProgressView().frame(minHeight: 44)
                }
            }
            .padding(16)
            .pageBackground()
            .navigationTitle("Rozpis k tisku")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Hotovo") { dismiss() } }
            }
            .onChange(of: date) { again() }
            .onChange(of: isNameless) { again() }
        }
    }

    private func again() {
        pdf = nil
        picture = nil
    }

    private var shown: [CampDaySheet] {
        (isNameless ? sheets.nameless : sheets.sheets).filter { date.isEmpty || $0.date == date }
    }

    private var html: String {
        """
        <!doctype html><html><head><meta charset="utf-8">
        <meta name="viewport" content="width=\(Int(shown.first?.width ?? 1123))">
        <style>@page { margin: 0 } html, body { margin: 0; padding: 0; background: #fff }
        .page { break-after: page } .page:last-child { break-after: auto }
        .page > svg { display: block; width: 100%; height: auto }</style></head>
        <body>\(shown.map { "<div class=\"page\">\($0.svg)</div>" }.joined())</body></html>
        """
    }

    private func keep(_ data: Data) {
        let folder = FileManager.default.temporaryDirectory
        let name = (sheets.title + " rozpis " + (isNameless ? "bez jmen " : "") + (date.isEmpty ? "všechny dny" : date))
            .components(separatedBy: CharacterSet(charactersIn: "/\\:?%*|\"<>"))
            .joined(separator: " ")
        let file = folder.appendingPathComponent(name).appendingPathExtension("pdf")

        guard (try? data.write(to: file, options: .atomic)) != nil else { return }
        pdf = file

        // One day also as a picture, for a chat.
        guard !date.isEmpty || sheets.sheets.count == 1, let image = Self.picture(of: data)?.pngData() else { return }
        let photo = folder.appendingPathComponent(name).appendingPathExtension("png")
        if (try? image.write(to: photo, options: .atomic)) != nil { picture = photo }
    }

    private static func picture(of pdf: Data) -> UIImage? {
        guard let provider = CGDataProvider(data: pdf as CFData), let page = CGPDFDocument(provider)?.page(at: 1) else { return nil }
        let box = page.getBoxRect(.mediaBox)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 3

        return UIGraphicsImageRenderer(size: box.size, format: format).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: box.size))
            context.cgContext.translateBy(x: 0, y: box.height)
            context.cgContext.scaleBy(x: 1, y: -1)
            context.cgContext.drawPDFPage(page)
        }
    }
}

// Shows the page and makes a PDF of it (A4) once it is drawn.
private struct SheetPreview: UIViewRepresentable {
    let html: String
    let onPdf: (Data) -> Void

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView()
        view.navigationDelegate = context.coordinator
        view.isOpaque = false
        view.backgroundColor = .white
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.onPdf = onPdf
        guard context.coordinator.html != html else { return }
        context.coordinator.html = html
        view.loadHTMLString(html, baseURL: nil)
    }

    final class Coordinator: NSObject, WKNavigationDelegate {
        var html = ""
        var onPdf: (Data) -> Void = { _ in }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            let made = html

            // The club's font is in the page; not before it is ready.
            webView.callAsyncJavaScript(
                "await document.fonts.ready; return document.querySelector('svg').viewBox.baseVal.width",
                arguments: [:],
                in: nil,
                in: .page
            ) { [weak self, weak webView] result in
                guard let self, let webView, self.html == made else { return }
                let width = (try? result.get()) as? Double ?? 794
                self.onPdf(Self.pdf(of: webView, isUpright: width < 900))
            }
        }

        private static func pdf(of webView: WKWebView, isUpright: Bool) -> Data {
            let paper = isUpright
                ? CGRect(x: 0, y: 0, width: 595.2, height: 841.8)
                : CGRect(x: 0, y: 0, width: 841.8, height: 595.2)
            let renderer = UIPrintPageRenderer()
            renderer.addPrintFormatter(webView.viewPrintFormatter(), startingAtPageAt: 0)
            renderer.setValue(NSValue(cgRect: paper), forKey: "paperRect")
            renderer.setValue(NSValue(cgRect: paper), forKey: "printableRect")

            return UIGraphicsPDFRenderer(bounds: paper).pdfData { context in
                let pages = renderer.numberOfPages
                renderer.prepare(forDrawingPages: NSRange(location: 0, length: pages))
                for page in 0..<pages {
                    context.beginPage()
                    renderer.drawPage(at: page, in: paper)
                }
            }
        }
    }
}

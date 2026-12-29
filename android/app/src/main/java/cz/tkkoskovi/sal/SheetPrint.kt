package cz.tkkoskovi.sal

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebChromeClient
import android.webkit.WebView

// The schedule's pages drawn by the web (A4 on its side): the system's print
// window prints them or saves them as a PDF.
object SheetPrint {
    // The page must live until it is printed.
    private var page: WebView? = null

    fun html(sheets: List<PrintSheet>) = """<!doctype html><html><head><meta charset="utf-8"><title>…</title>
        <style>@page { size: A4 landscape; margin: 0 } html, body { margin: 0; padding: 0; background: #fff }
        .page { break-after: page; max-height: 209.8mm; overflow: hidden } .page:last-child { break-after: auto }
        .page > svg { display: block; width: 100%; height: auto }</style></head>
        <body>${sheets.joinToString("") { """<div class="page">${it.svg}</div>""" }}
        <script>Promise.all([...document.fonts].map((font) => font.load())).catch(() => {}).then(() => { document.title = "$READY" })</script>
        </body></html>"""

    @SuppressLint("SetJavaScriptEnabled")
    fun print(context: Context, sheets: List<PrintSheet>, name: String) {
        val view = WebView(context)
        page = view
        // Only for the script above: the club's font is in the page, not before
        // it is ready.
        view.settings.javaScriptEnabled = true
        view.settings.allowFileAccess = false
        view.webChromeClient = object : WebChromeClient() {
            override fun onReceivedTitle(view: WebView, title: String?) {
                if (title != READY || page !== view || (context as? Activity)?.isFinishing == true) return
                view.webChromeClient = null
                val attributes = PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4.asLandscape())
                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                    .setColorMode(PrintAttributes.COLOR_MODE_COLOR)
                    .build()
                (context.getSystemService(Context.PRINT_SERVICE) as PrintManager)
                    .print(name, view.createPrintDocumentAdapter(name), attributes)
            }
        }
        view.loadDataWithBaseURL(null, html(sheets), "text/html", "utf-8", null)
    }

    private const val READY = "tisk"
}

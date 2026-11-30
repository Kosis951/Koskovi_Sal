import CoreImage.CIFilterBuiltins
import SwiftUI
import UIKit

// One's own registration: what to pay and how (QR code), and what it holds.
struct CampPaymentView: View {
    let token: String
    @State private var found: CampPaymentResponse?
    @State private var error: String?
    @State private var isCancelling = false

    var body: some View {
        BrandSheet(
            title: found?.registration.cancelledAt != nil ? "Přihláška je zrušená" : "Přihláška je odeslaná",
            subtitle: found.map { "\($0.camp.title) · \($0.camp.range)" }
        ) {
            if let found {
                content(found)
            } else if let error {
                ErrorBanner(text: error)
            } else {
                ProgressView().frame(maxWidth: .infinity).padding(.vertical, 40)
            }
        }
        .task { await load() }
        .alert("Zrušit přihlášku?", isPresented: $isCancelling) {
            Button("Zpět", role: .cancel) {}
            Button("Zrušit přihlášku", role: .destructive) { Task { await cancel() } }
        } message: {
            Text(cancelText + " Obnovit ji pak může jen organizátor.")
        }
    }

    private var cancelText: String {
        guard let cancellation = found?.cancellation else { return "" }
        if cancellation.fee > 0 { return "Storno je dnes \(cancellation.percent) %, tedy \(Camp.czk(cancellation.fee))." }
        if cancellation.percent > 0 && found?.registration.isAmountOpen == true {
            return "Storno je dnes \(cancellation.percent) %, částku domluvíš s organizátorem."
        }
        return "Dnes je zrušení zdarma."
    }

    private func load() async {
        if Demo.isOn {
            found = Demo.campPayment
            return
        }
        do {
            found = try await API.get("/api/soustredeni/platba/\(API.segment(token))", as: CampPaymentResponse.self)
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func cancel() async {
        guard let cancellation = found?.cancellation else { return }
        do {
            _ = try await API.send(
                "POST",
                "/api/soustredeni/platba/\(API.segment(token))/zrusit",
                body: ["fee": cancellation.fee],
                as: MessageResponse.self
            )
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
        await load()
    }

    private func cancelledText(_ registration: CampRegistration) -> String {
        let fee = registration.cancelFee ?? 0
        if fee > 0 {
            let start = "Přihláška je zrušená, storno \(registration.cancelPercent ?? 0) % je \(Camp.czk(fee))."
            return registration.paidAt == nil ? start : start + " Organizátor ti vrátí \(Camp.czk(registration.amount - fee))."
        }
        if registration.paidAt != nil { return "Přihláška je zrušená, organizátor ti vrátí \(Camp.czk(registration.amount))." }
        if registration.isAmountOpen, let percent = registration.cancelPercent, percent > 0 {
            return "Přihláška je zrušená, storno je \(percent) %. Částku s tebou domluví organizátor."
        }
        return "Přihláška je zrušená, nic neplatíš."
    }

    @ViewBuilder
    private func content(_ found: CampPaymentResponse) -> some View {
        let registration = found.registration

        if let error {
            ErrorBanner(text: error)
        }
        if registration.cancelledAt != nil {
            Label(cancelledText(registration), systemImage: "xmark.circle")
                .font(.subheadline.weight(.medium))
                .foregroundStyle(Theme.cleanup.ink)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 14).fill(Theme.cleanup.background))
            if let payment = found.payment { paymentCard(payment, title: "Zaplať storno QR kódem") }
        } else if registration.paidAt != nil {
            NoticeBanner(text: "Platbu máme, děkujeme. Těšíme se na tebe!")
        } else if let payment = found.payment {
            paymentCard(payment)
        } else if registration.isAmountOpen {
            Label("Přijedeš s vlastním ubytováním. Částku s tebou domluví organizátor, QR kód k platbě se pak objeví tady.", systemImage: "hourglass")
                .font(.subheadline.weight(.medium))
                .foregroundStyle(Theme.cleanup.ink)
                .padding(14)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(RoundedRectangle(cornerRadius: 14).fill(Theme.cleanup.background))
        } else {
            NoticeBanner(text: "Za soustředění se předem nic neplatí.")
        }

        if let lessons = found.lessonPlan, !lessons.isEmpty {
            VStack(spacing: 10) {
                CardHead(title: "Tvoje lekce")
                ForEach(lessons, id: \.self) { lesson in
                    InfoLine(label: "\(Dates.shortDay(lesson.date)) · \(lesson.start)–\(lesson.end)", value: lesson.trainer)
                }
                FieldNote(text: "Časy se můžou ještě změnit, před soustředěním se sem podívej znovu.")
            }
            .card()
        }

        VStack(spacing: 10) {
            CardHead(title: "Tvoje přihláška")
            InfoLine(label: "Kdo", value: registration.name)
            InfoLine(label: "Dny", value: registration.days.map(Dates.shortDay).joined(separator: ", "))
            if !registration.arrivalText.isEmpty {
                InfoLine(label: "Příjezd a odjezd", value: registration.arrivalText)
            }
            if found.camp.places > 0 || registration.accommodation == "own" {
                InfoLine(label: "Ubytování", value: registration.accommodation == "own" ? "vlastní" : "v ceně")
            }
            if !found.camp.meals.isEmpty {
                InfoLine(label: "Jídlo", value: registration.meals.isEmpty ? "bez jídla" : registration.meals.map(\.name).joined(separator: ", "))
            }
            ForEach(registration.lessons, id: \.trainerId) { lesson in
                InfoLine(label: "Lekce · \(lesson.name)", value: "\(lesson.count) × \(Camp.money(lesson.price, lesson.currency))")
            }
            if let total = found.camp.lessonsTotal(registration.lessons.map { ($0.count, $0.price, $0.currency) }) {
                InfoLine(label: "Lekce celkem (na místě)", value: total)
            }
            FieldNote(text: "Přihlášku najdeš v Info v Moje přihlášky. Potřebuješ něco změnit? Ozvi se organizátorovi.")
        }
        .card()

        if found.cancellation != nil {
            DangerButton(title: "Zrušit přihlášku", systemImage: "xmark.circle") { isCancelling = true }
        }
    }

    private func paymentCard(_ payment: CampPayment, title: String = "Zaplať QR kódem") -> some View {
        VStack(spacing: 14) {
            CardHead(title: title, note: Camp.czk(payment.amount))
            if let image = Self.qrImage(payment.qrText) {
                Image(uiImage: image)
                    .interpolation(.none)
                    .resizable()
                    .scaledToFit()
                    .frame(maxWidth: 230)
                    .accessibilityLabel("QR kód k platbě")
                ShareLink(item: Image(uiImage: image), preview: SharePreview("QR platba", image: Image(uiImage: image))) {
                    Label("Uložit nebo sdílet QR kód", systemImage: "square.and.arrow.up")
                }
                .buttonStyle(SecondaryButtonStyle())
                FieldNote(text: "Platíš na tomhle telefonu? QR kód ulož do fotek a v bankovní aplikaci ho otevři z galerie, nebo zadej platbu ručně.")
            }
            CopyLine(label: "Částka", value: Camp.czk(payment.amount), copied: String(payment.amount))
            CopyLine(label: "Číslo účtu", value: payment.account)
            CopyLine(label: "Variabilní symbol", value: payment.variableSymbol)
            if let message = payment.message { CopyLine(label: "Zpráva", value: message) }
            if let payBy = payment.payBy { InfoLine(label: "Zaplať do", value: Dates.shortDay(payBy)) }
            if let note = payment.payNote, !note.isEmpty { FieldNote(text: note) }
        }
        .card()
    }

    // With a white edge, so it can be read from the gallery too.
    static func qrImage(_ text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage,
              let code = CIContext().createCGImage(output, from: output.extent) else { return nil }
        let size = CGSize(width: 900, height: 900)
        let edge: CGFloat = 60

        return UIGraphicsImageRenderer(size: size).image { context in
            UIColor.white.setFill()
            context.fill(CGRect(origin: .zero, size: size))
            context.cgContext.interpolationQuality = .none
            UIImage(cgImage: code).draw(in: CGRect(x: edge, y: edge, width: size.width - 2 * edge, height: size.height - 2 * edge))
        }
    }
}

// A value to copy into the bank's app.
private struct CopyLine: View {
    let label: String
    let value: String
    var copied: String?
    @State private var isCopied = false

    var body: some View {
        Button {
            UIPasteboard.general.string = copied ?? value
            isCopied = true
        } label: {
            HStack {
                Text(label).font(.subheadline).foregroundStyle(Theme.inkMuted)
                Spacer(minLength: 12)
                Text(value).font(.subheadline.weight(.semibold)).foregroundStyle(Theme.ink)
                Image(systemName: isCopied ? "checkmark.circle.fill" : "doc.on.doc")
                    .font(.subheadline)
                    .foregroundStyle(isCopied ? Theme.free.ink : Theme.accent)
            }
            .frame(minHeight: 34)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint("Zkopíruje")
    }
}

import CoreImage.CIFilterBuiltins
import SwiftUI
import UIKit

// One's own registration: what to pay and how (QR code), and what it holds.
struct CampPaymentView: View {
    let token: String
    @State private var found: CampPaymentResponse?
    @State private var error: String?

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
        .task {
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
    }

    @ViewBuilder
    private func content(_ found: CampPaymentResponse) -> some View {
        let registration = found.registration

        if registration.cancelledAt != nil {
            EmptyView()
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

        VStack(spacing: 10) {
            CardHead(title: "Tvoje přihláška")
            InfoLine(label: "Kdo", value: registration.name)
            InfoLine(label: "Dny", value: registration.days.map(Dates.shortDay).joined(separator: ", "))
            if found.camp.places > 0 || registration.accommodation == "own" {
                InfoLine(label: "Ubytování", value: registration.accommodation == "own" ? "vlastní" : "v ceně")
            }
            if !found.camp.meals.isEmpty {
                InfoLine(label: "Jídlo", value: registration.meals.isEmpty ? "bez jídla" : registration.meals.map(\.name).joined(separator: ", "))
            }
            ForEach(registration.lessons, id: \.trainerId) { lesson in
                InfoLine(label: "Lekce · \(lesson.name)", value: "\(lesson.count) × \(Camp.czk(lesson.price))")
            }
            FieldNote(text: "Přihlášku najdeš v Info v Moje přihlášky. Potřebuješ něco změnit? Ozvi se organizátorovi.")
        }
        .card()
    }

    private func paymentCard(_ payment: CampPayment) -> some View {
        VStack(spacing: 14) {
            CardHead(title: "Zaplať QR kódem", note: Camp.czk(payment.amount))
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

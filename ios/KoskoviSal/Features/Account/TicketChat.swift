import Observation
import SwiftUI

// The problems and ideas people sent (FeedbackView) are tickets: each has a
// chat between its sender and whoever manages the accounts.

struct TicketLink: Identifiable, Equatable {
    let id: String
}

struct MyTicket: Decodable, Identifiable, Hashable {
    let id: String
    let kind: String
    let message: String
    let status: String
    let unread: Bool
}

// The account's own tickets and the numbers on the tabs.
@MainActor
@Observable
final class TicketsModel {
    static let shared = TicketsModel()

    private struct Response: Decodable {
        let feedback: [MyTicket]
        let unread: Int
        let staffUnread: Int
    }

    private(set) var mine: [MyTicket] = []
    private(set) var unread = 0
    // For the managers: tickets nobody of them has read yet.
    private(set) var staffUnread = 0

    func load() async {
        if Demo.isOn { return }

        do {
            let response = try await API.get("/api/feedback/mine", as: Response.self)
            mine = response.feedback
            unread = response.unread
            staffUnread = response.staffUnread
        } catch APIError.server {
            // Signed out, or the web does not have the chats yet.
            mine = []
            unread = 0
            staffUnread = 0
        } catch {
            // Offline: keep what is there.
        }
    }
}

// Účet → Moje hlášení, once there is something.
struct MyTicketsCard: View {
    @State private var model = TicketsModel.shared

    var body: some View {
        if !model.mine.isEmpty {
            VStack(alignment: .leading, spacing: 4) {
                SectionTitle(text: "Moje hlášení", systemImage: "bubble.left.and.bubble.right")
                VStack(spacing: 0) {
                    ForEach(model.mine) { ticket in
                        if ticket.id != model.mine.first?.id {
                            Divider().padding(.leading, 44)
                        }
                        Button {
                            AppNavigation.shared.openedTicket = TicketLink(id: ticket.id)
                        } label: {
                            row(ticket)
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(.horizontal, 8)
                .card(padding: 8)
            }
        }
    }

    private func row(_ ticket: MyTicket) -> some View {
        HStack(spacing: 12) {
            Image(systemName: ticket.kind == "problem" ? "exclamationmark.bubble" : "lightbulb")
                .foregroundStyle(Theme.accent)
                .frame(width: 30)
            VStack(alignment: .leading, spacing: 1) {
                Text(ticket.message)
                    .font(.body.weight(.semibold))
                    .foregroundStyle(Theme.ink)
                    .lineLimit(1)
                Text(ticket.unread ? "Nová odpověď" : ticket.status == "done" ? "Vyřízeno" : "Řeší se")
                    .font(.caption.weight(ticket.unread ? .bold : .regular))
                    .foregroundStyle(ticket.unread ? Theme.accent : Theme.inkMuted)
            }
            Spacer(minLength: 8)
            if ticket.unread {
                Circle().fill(Theme.now).frame(width: 9, height: 9)
            }
            Image(systemName: "chevron.right").font(.caption.weight(.bold)).foregroundStyle(Theme.inkSoft)
        }
        .padding(.vertical, 11)
        .contentShape(Rectangle())
    }
}

// The chat itself, for the sender and the managers.
struct TicketChatView: View {
    let id: String
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @State private var chat: Chat?
    @State private var text = ""
    @State private var isSending = false
    @State private var error: String?

    private struct Chat: Decodable {
        struct Ticket: Decodable {
            let kind: String
            let message: String
            let status: String
            let createdAt: String
            let mine: Bool
            var authorName: String?
        }

        struct Message: Decodable, Identifiable {
            let id: String
            let message: String
            let createdAt: String
            let authorName: String
            let mine: Bool
        }

        let canReply: Bool
        let feedback: Ticket
        let messages: [Message]
    }

    var body: some View {
        VStack(spacing: 0) {
            header

            ScrollViewReader { proxy in
                ScrollView {
                    VStack(spacing: 12) {
                        if let chat {
                            conversation(chat)
                        } else if error == nil {
                            ProgressView().padding(.vertical, 30)
                        }
                        if let error {
                            ErrorBanner(text: error)
                        }
                        Color.clear.frame(height: 1).id("end")
                    }
                    .padding(16)
                }
                .scrollDismissesKeyboard(.interactively)
                .defaultScrollAnchor(.bottom)
                .onChange(of: chat?.messages.count) {
                    withAnimation { proxy.scrollTo("end", anchor: .bottom) }
                }
            }
        }
        .background(Theme.page.ignoresSafeArea())
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if chat?.canReply == true {
                input
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .presentationCornerRadius(26)
        // New messages come by themselves while the chat is on the screen.
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            while !Task.isCancelled {
                await load()
                try? await Task.sleep(for: .seconds(10))
            }
        }
        .onDisappear { Keyboard.hide() }
    }

    private var header: some View {
        HStack(alignment: .center, spacing: 12) {
            VStack(alignment: .leading, spacing: 2) {
                Text(chat.map { $0.feedback.mine ? "Chat se správcem" : $0.feedback.authorName ?? "Bez přihlášení" } ?? "Chat")
                    .font(.title3.weight(.heavy))
                    .foregroundStyle(.white)
                if let ticket = chat?.feedback {
                    Text((ticket.kind == "problem" ? "Nahlášený problém" : "Nápad na zlepšení") + (ticket.status == "done" ? " · Vyřízeno" : ""))
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(Theme.accentSoft)
                }
            }
            Spacer(minLength: 8)
            Button {
                dismiss()
            } label: {
                Image(systemName: "xmark")
                    .font(.subheadline.weight(.bold))
                    .foregroundStyle(.white)
                    .frame(width: 34, height: 34)
                    .background(Circle().fill(.white.opacity(0.18)))
            }
            .accessibilityLabel("Zavřít")
        }
        .padding(.horizontal, 18)
        .padding(.top, 22)
        .padding(.bottom, 16)
        .background(Theme.gradient)
    }

    @ViewBuilder
    private func conversation(_ chat: Chat) -> some View {
        TicketBubble(
            author: chat.feedback.authorName ?? "Bez přihlášení",
            createdAt: chat.feedback.createdAt,
            text: chat.feedback.message,
            mine: chat.feedback.mine
        )
        ForEach(chat.messages) { message in
            TicketBubble(author: message.authorName, createdAt: message.createdAt, text: message.message, mine: message.mine)
        }
        if !chat.canReply {
            note("Tohle přišlo bez přihlášení, odpovědět v aplikaci nejde.")
        } else if chat.feedback.mine, chat.feedback.status == "done" {
            note("Je to vyřízené. Když napíšeš, znovu se to otevře.")
        } else if chat.feedback.mine, chat.messages.isEmpty {
            note("Odpověď správce najdeš tady.")
        }
    }

    private func note(_ text: String) -> some View {
        Text(text)
            .font(.footnote)
            .foregroundStyle(Theme.inkMuted)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
    }

    private var trimmed: String {
        text.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var input: some View {
        HStack(alignment: .bottom, spacing: 10) {
            TextField("Napiš zprávu…", text: $text, axis: .vertical)
                .lineLimit(1...5)
                .padding(.horizontal, 14)
                .padding(.vertical, 11)
                .background(RoundedRectangle(cornerRadius: 20).fill(Theme.subtle))
                .overlay(RoundedRectangle(cornerRadius: 20).stroke(Theme.line, lineWidth: 1))
            Button {
                Task { await send() }
            } label: {
                Group {
                    if isSending {
                        ProgressView().tint(.white)
                    } else {
                        Image(systemName: "arrow.up").font(.headline.weight(.bold)).foregroundStyle(.white)
                    }
                }
                .frame(width: 44, height: 44)
                .background(Circle().fill(Theme.gradient))
                .opacity(trimmed.isEmpty ? 0.5 : 1)
            }
            .disabled(trimmed.isEmpty || isSending)
            .accessibilityLabel("Odeslat")
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 10)
        .background(Theme.surface.ignoresSafeArea(edges: .bottom))
    }

    private func load() async {
        do {
            chat = try await API.get("/api/feedback/\(API.segment(id))", as: Chat.self)
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func send() async {
        let message = trimmed
        guard !message.isEmpty, !isSending else { return }
        isSending = true
        defer { isSending = false }

        do {
            _ = try await API.send("POST", "/api/feedback/\(API.segment(id))/zpravy", body: ["message": message], as: Empty.self)
            text = ""
            await load()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

private struct TicketBubble: View {
    let author: String
    let createdAt: String
    let text: String
    let mine: Bool

    var body: some View {
        VStack(alignment: mine ? .trailing : .leading, spacing: 4) {
            Text("\(mine ? "Ty" : author) · \(Dates.dateTime(createdAt))")
                .font(.caption)
                .foregroundStyle(Theme.inkSoft)
            Text(text)
                .font(.body)
                .foregroundStyle(mine ? Color.white : Theme.ink)
                .textSelection(.enabled)
                .padding(.horizontal, 14)
                .padding(.vertical, 9)
                .background(RoundedRectangle(cornerRadius: 18).fill(mine ? Theme.accent : Theme.surface))
                .overlay(RoundedRectangle(cornerRadius: 18).stroke(mine ? Color.clear : Theme.line, lineWidth: 1))
        }
        .padding(mine ? .leading : .trailing, 44)
        .frame(maxWidth: .infinity, alignment: mine ? .trailing : .leading)
    }
}

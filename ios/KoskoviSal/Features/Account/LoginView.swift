import SwiftUI

// Full-screen sign-in in the club's colours (shown from Účet and Lekce).
struct LoginView: View {
    @Environment(SessionModel.self) private var session
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var username = ""
    @State private var password = ""
    @State private var showsPassword = false
    @State private var isSigningIn = false
    @State private var isRegistering = false
    // A trainer's link pasted by hand.
    @State private var isLinking = false
    @State private var link = ""
    @State private var error: String?
    @State private var focusesPassword = false
    @State private var fields = CredentialFields()

    var body: some View {
        ZStack {
            Theme.gradient.ignoresSafeArea()

            ScrollView {
                VStack(spacing: 26) {
                    VStack(spacing: 14) {
                        Image("LogoMark")
                            .resizable()
                            .scaledToFit()
                            .frame(width: 92, height: 82)
                            .padding(.top, 36)
                            .accessibilityHidden(true)
                        Text("Vítej v TK Koškovi")
                            .font(.largeTitle.weight(.heavy))
                            .foregroundStyle(.white)
                            .multilineTextAlignment(.center)
                        Text("Přihlas se stejným účtem jako na webu sal.tkkoskovi.cz.")
                            .font(.callout)
                            .foregroundStyle(Theme.accentSoft)
                            .multilineTextAlignment(.center)
                    }

                    VStack(spacing: 16) {
                        FieldBox(label: "Přihlašovací jméno") {
                            CredentialField(
                                kind: .username,
                                fields: fields,
                                placeholder: "jméno",
                                text: $username,
                                takesFocus: .constant(false),
                                onSubmit: { focusesPassword = true }
                            )
                        }

                        FieldBox(label: "Heslo") {
                            HStack {
                                CredentialField(
                                    kind: .password,
                                    fields: fields,
                                    placeholder: "heslo",
                                    text: $password,
                                    showsPassword: showsPassword,
                                    takesFocus: $focusesPassword,
                                    onSubmit: { Task { await signIn() } }
                                )

                                Button {
                                    showsPassword.toggle()
                                } label: {
                                    Image(systemName: showsPassword ? "eye.slash" : "eye")
                                        .foregroundStyle(Theme.inkSoft)
                                }
                                .accessibilityLabel(showsPassword ? "Skrýt heslo" : "Zobrazit heslo")
                            }
                        }

                        if let error {
                            ErrorBanner(text: error)
                        }

                        Button {
                            Task { await signIn() }
                        } label: {
                            if isSigningIn {
                                ProgressView().tint(.white)
                            } else {
                                Text("Přihlásit se")
                            }
                        }
                        .buttonStyle(PrimaryButtonStyle())
                        .disabled(isSigningIn)
                        Button("Zapomenuté heslo?") { openURL(AppConfig.webURL("/zapomenute-heslo")) }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Theme.accent)
                            .frame(maxWidth: .infinity)
                    }
                    .padding(22)
                    .background(RoundedRectangle(cornerRadius: 26, style: .continuous).fill(Theme.surface))
                    .shadow(color: .black.opacity(0.18), radius: 24, y: 10)

                    VStack(spacing: 10) {
                        Text("Nemáš účet?")
                            .font(.subheadline.weight(.bold))
                            .foregroundStyle(.white)
                        Button("Zaregistrovat se") { isRegistering = true }
                            .font(.headline)
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .background(Capsule().stroke(.white.opacity(0.7), lineWidth: 1.5))
                        Button("Jsem externí trenér a mám odkaz") {
                            link = ""
                            isLinking = true
                        }
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .frame(minHeight: 44)
                        Text("Kalendář sálu a rozpis vidíš i bez přihlášení.")
                            .font(.footnote)
                            .foregroundStyle(Theme.accentSoft)
                            .multilineTextAlignment(.center)
                    }
                    .padding(.horizontal, 12)
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 30)
            }
            .scrollDismissesKeyboard(.interactively)
        }
        .overlay(alignment: .topTrailing) {
            Button {
                dismiss()
            } label: {
                Image(systemName: "xmark")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(width: 36, height: 36)
                    .background(Circle().fill(.white.opacity(0.18)))
            }
            .padding(16)
            .accessibilityLabel("Zavřít")
        }
        .alert("Odkaz na tvůj rozpis", isPresented: $isLinking) {
            TextField("https://…", text: $link)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            Button("Otevřít rozpis") {
                guard let token = TrainerAccess.token(in: link) else {
                    error = "To není odkaz na rozpis trenéra. Vlož celý odkaz, který ti přišel."
                    return
                }
                dismiss()
                Task { await TrainerAccess.shared.open(token, session: session) }
            }
            Button("Zpět", role: .cancel) {}
        } message: {
            Text("Vlož odkaz, který ti poslal organizátor soustředění. Účet k tomu nepotřebuješ.")
        }
        .sheet(isPresented: $isRegistering) {
            RegisterView { dismiss() }
        }
    }

    private func signIn() async {
        guard !isSigningIn else { return }

        // What is written in the fields, also when a saved password got there
        // without the screen noticing.
        let username = (fields.username?.text ?? self.username).trimmingCharacters(in: .whitespacesAndNewlines)
        let password = fields.password?.text ?? self.password

        guard !username.isEmpty, !password.isEmpty else {
            error = "Vyplň přihlašovací jméno i heslo."
            return
        }

        isSigningIn = true
        defer { isSigningIn = false }

        do {
            try await session.signIn(username: username, password: password)
            self.password = ""
            error = nil
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

import SwiftUI

struct AdminUsersView: View {
    @State private var users: [AdminUser] = []
    @State private var requests: [TrainerRequest] = []
    @State private var deciding: String?
    @State private var isLoading = false
    @State private var error: String?
    @State private var notice: String?
    @State private var search = ""
    @State private var editing: AdminUser?
    @State private var isAdding = false

    @State private var group = "all"
    @State private var mailOn = false

    private var filtered: [AdminUser] { found.filter { matches($0, group) } }

    private func matches(_ user: AdminUser, _ group: String) -> Bool {
        switch group {
        case "noEmail": return (user.email ?? "").isEmpty && user.roleValue != .admin
        case "noSurname": return user.lacksSurname
        default: return group == "all" || (user.clubMember == true) == (group == "club")
        }
    }

    private func title(_ group: String, _ label: String) -> (String, String) {
        (group, "\(label) (\(found.filter { matches($0, group) }.count))")
    }

    private var found: [AdminUser] {
        let query = search.trimmingCharacters(in: .whitespaces).lowercased()
        guard !query.isEmpty else { return users }
        return users.filter {
            [$0.username, $0.displayName ?? "", $0.firstName ?? "", $0.lastName ?? "", $0.email ?? ""]
                .joined(separator: " ").lowercased().contains(query)
        }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 12) {
                if let notice {
                    NoticeBanner(text: notice)
                }
                AdminState(isLoading: isLoading, error: error, isEmpty: users.isEmpty, emptyText: "Zatím žádní uživatelé.")

                if !requests.isEmpty {
                    VStack(alignment: .leading, spacing: 12) {
                        Label("Žádosti o trenérský účet (\(requests.count))", systemImage: "graduationcap")
                            .font(.headline)
                            .foregroundStyle(Theme.ink)
                        ForEach(requests) { request in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(request.name).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                                Text([request.username, request.email, request.requestedAt.map(Dates.dateTime)].compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption)
                                    .foregroundStyle(Theme.inkMuted)
                                HStack(spacing: 10) {
                                    Button("Zamítnout") { Task { await decide(request, approve: false) } }
                                        .buttonStyle(SecondaryButtonStyle())
                                    Button("Schválit") { Task { await decide(request, approve: true) } }
                                        .buttonStyle(PrimaryButtonStyle())
                                }
                                .disabled(deciding != nil)
                            }
                            .padding(12)
                            .background(RoundedRectangle(cornerRadius: 14).fill(Theme.subtle))
                        }
                    }
                    .card()
                    .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(Theme.accent, lineWidth: 1.5))
                }

                // To find who still lacks the label.
                if users.contains(where: { $0.clubMember != nil }) {
                    MenuField(
                        label: "Ukázat",
                        options: [title("all", "Všichni"), title("club", "TK Koškovi"), title("others", "Bez označení TK"), title("noEmail", "Bez e-mailu"), title("noSurname", "Bez příjmení")],
                        selection: $group
                    )
                    .card()
                }

                ForEach(filtered) { user in
                    Button {
                        editing = user
                    } label: {
                        HStack(spacing: 12) {
                            Text(String(user.fullName.prefix(1)).uppercased())
                                .font(.headline)
                                .foregroundStyle(.white)
                                .frame(width: 40, height: 40)
                                .background(Circle().fill(Theme.gradient))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(user.fullName).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                                Text([user.username, user.email].compactMap { $0 }.joined(separator: " · "))
                                    .font(.caption)
                                    .foregroundStyle(Theme.inkMuted)
                                    .lineLimit(1)
                                if let partner = user.partner {
                                    Text("v páru: \(partner.name)").font(.caption).foregroundStyle(Theme.inkMuted).lineLimit(1)
                                }
                                if let until = user.temporaryUntil {
                                    Text("dočasný, smaže se po \(Dates.shortDay(until))")
                                        .font(.caption.weight(.semibold)).foregroundStyle(Theme.cleanup.ink)
                                }
                                if let children = user.children, !children.isEmpty {
                                    Text("děti: \(children.joined(separator: ", "))").font(.caption).foregroundStyle(Theme.inkMuted).lineLimit(1)
                                }
                                let missing = [
                                    (user.email ?? "").isEmpty && user.roleValue != .admin ? "bez e-mailu" : nil,
                                    user.lacksSurname ? "bez příjmení" : nil,
                                ].compactMap { $0 }
                                if !missing.isEmpty {
                                    Text(missing.joined(separator: " · ")).font(.caption.weight(.semibold)).foregroundStyle(Theme.cleanup.ink)
                                }
                            }
                            Spacer()
                            if user.clubMember == true {
                                Badge(text: "TK", style: Theme.training)
                                    .accessibilityLabel("TK Koškovi")
                            }
                            Badge(text: badge(user), style: user.preset == nil && user.roleValue != .admin ? Theme.cleanup : style(for: user.roleValue))
                        }
                        .card(padding: 12)
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding(16)
        }
        .pageBackground()
        .navigationTitle("Uživatelé (\(users.count))")
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $search, prompt: "Hledat jméno nebo e-mail")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { isAdding = true } label: { Image(systemName: "person.badge.plus") }
                    .accessibilityLabel("Přidat uživatele")
            }
        }
        .refreshable { await load() }
        .task { await load() }
        .sheet(item: $editing) { user in
            AdminUserEditView(user: user, users: users, mailOn: mailOn) { message in
                notice = message
                Task { await load() }
            }
        }
        .sheet(isPresented: $isAdding) {
            AdminUserEditView(user: nil, mailOn: mailOn) { message in
                notice = message
                Task { await load() }
            }
        }
    }

    private func badge(_ user: AdminUser) -> String {
        if user.roleValue == .admin { return Role.admin.label }
        if let preset = user.preset.flatMap(Role.init(rawValue:)) { return preset.label }
        return user.permissions == nil ? (user.roleValue?.label ?? user.role) : "Vlastní práva"
    }

    private func decide(_ request: TrainerRequest, approve: Bool) async {
        deciding = request.username
        defer { deciding = nil }

        do {
            let response = try await API.send(
                "PATCH",
                "/api/admin-users",
                body: ["trainerRequest": approve ? "approve" : "decline", "username": request.username],
                as: MessageResponse.self
            )
            notice = response.message
            await load()
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func style(for role: Role?) -> KindStyle {
        switch role {
        case .admin: return Theme.busy
        case .manager: return Theme.event
        case .trainer: return Theme.free
        default: return Theme.training
        }
    }

    private func load() async {
        isLoading = true
        defer { isLoading = false }

        do {
            let response = try await API.get("/api/admin-users", as: AdminUsersResponse.self)
            users = response.users
            requests = response.trainerRequests ?? []
            mailOn = response.mailOn ?? false
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Edit an account (role, new password, delete) or add one (user == nil).
struct AdminUserEditView: View {
    let user: AdminUser?
    var users: [AdminUser] = []
    var mailOn = false
    let onDone: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var username = ""
    @State private var role = "viewer"
    @State private var permissions = Permissions.preset(.viewer)
    @State private var isClubMember = false
    @State private var password = ""
    @State private var email = ""
    @State private var firstName = ""
    @State private var lastName = ""
    // The account's partner once saved (empty: none).
    @State private var partner = ""
    // The children's names, separated by commas.
    @State private var children = ""
    @State private var linkMessage: String?
    @State private var isSaving = false
    @State private var isConfirmingDelete = false
    @State private var error: String?

    private static let roles: [(String, String)] = [
        ("viewer", "Tanečník"),
        ("trainer", "Trenér"),
        ("manager", "Správa sálu"),
    ]

    var body: some View {
        BrandSheet(
            title: user?.fullName ?? "Nový uživatel",
            subtitle: user?.username,
            primaryTitle: "Uložit",
            primaryDisabled: user == nil && (username.count < 3 || password.count < 8),
            isWorking: isSaving,
            onPrimary: { Task { await save() } }
        ) {
            if let user {
                VStack(spacing: 10) {
                    InfoLine(label: "Přihlašovací jméno", value: user.username)
                    if let created = user.createdAt { InfoLine(label: "Vytvořen", value: Dates.dateTime(created)) }
                    if let by = user.createdBy { InfoLine(label: "Kým / jak", value: by) }
                    if let until = user.temporaryUntil {
                        InfoLine(label: "Smaže se po", value: Dates.shortDay(until))
                        FieldNote(text: "Natrvalo zůstane, když ho označíš TK Koškovi nebo mu změníš práva.")
                    }
                }
                .card()
                VStack(alignment: .leading, spacing: 10) {
                    FieldBox(label: "Jméno") {
                        TextField("Jana", text: $firstName)
                            .textContentType(.givenName)
                    }
                    FieldBox(label: "Příjmení") {
                        TextField("Nováková", text: $lastName)
                            .textContentType(.familyName)
                    }
                    if user.lacksSurname {
                        FieldNote(text: "Účet nemá vyplněné příjmení.")
                    }
                }
                .card()
            } else {
                VStack(spacing: 14) {
                    FieldBox(label: "Přihlašovací jméno") {
                        TextField("jméno", text: $username)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                }
                .card()
            }

            if let user, user.partnerAsked != nil {
                PartnerPicker(user: user, users: users, partner: $partner)
            }

            if user?.children != nil {
                VStack(alignment: .leading, spacing: 10) {
                    FieldBox(label: "Děti (jméno a příjmení)") {
                        TextField("Jana Malá, Petr Malý", text: $children)
                            .textInputAutocapitalization(.words)
                            .autocorrectionDisabled()
                    }
                    FieldNote(text: "Rodič uvidí v rozpisu soustředění i lekce svých dětí, druhý účet nepotřebuje. Jméno napiš tak, jak je v přihlášce, víc dětí odděl čárkou.")
                }
                .card()
            }

            if let user, user.roleValue != .admin {
                VStack(alignment: .leading, spacing: 10) {
                    FieldBox(label: "E-mail") {
                        TextField("jana@seznam.cz", text: $email)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                    }
                    if (user.email ?? "").isEmpty {
                        FieldNote(text: "Účet nemá e-mail, odkaz na nové heslo mu nepůjde poslat.")
                    }
                    Button {
                        Task { await sendLink(user) }
                    } label: {
                        Label("Poslat odkaz na nové heslo", systemImage: "envelope")
                    }
                    .buttonStyle(SecondaryButtonStyle())
                    .disabled(!mailOn || (user.email ?? "").isEmpty)
                    if let linkMessage {
                        FieldNote(text: linkMessage)
                    } else if !mailOn {
                        FieldNote(text: "Půjde to, až bude na serveru zapnuté posílání e-mailů.")
                    }
                }
                .card()
            }

            if user?.clubMember != nil {
                Toggle(isOn: $isClubMember) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("TK Koškovi").font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                        Text("Člen klubu, vidí i soustředění jen pro TK Koškovi.").font(.caption).foregroundStyle(Theme.inkMuted)
                    }
                }
                .tint(Theme.accent)
                .card()
            }

            if user?.roleValue != .admin {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Předvolba").font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                    // Only choosing a preset sets the sections (not opening the
                    // window, which would overwrite custom ones).
                    ChoicePills(options: Self.roles, selection: Binding(
                        get: { role },
                        set: {
                            role = $0
                            permissions = Permissions.preset(Role(rawValue: $0))
                        }
                    ))
                    if user != nil {
                        Divider()
                        Text("Práva po sekcích").font(.footnote.weight(.semibold)).foregroundStyle(Theme.inkMuted)
                        ForEach(Permissions.sections) { section in
                            MenuField(label: section.label, options: section.options, selection: Binding(
                                get: { permissions[keyPath: section.key] },
                                set: { permissions[keyPath: section.key] = $0 }
                            ))
                        }
                        FieldNote(text: "Předvolba nastaví sekce, pak je můžeš upravit.")
                    }
                }
                .card()
            }

            VStack(spacing: 10) {
                FieldBox(label: user == nil ? "Heslo (aspoň 8 znaků)" : "Nové heslo") {
                    SecureField(user == nil ? "heslo" : "nevyplněno = beze změny", text: $password)
                        .textContentType(.newPassword)
                }
                if user != nil {
                    FieldNote(text: "Nové heslo předej uživateli osobně, dosavadní přestane platit.")
                }
            }
            .card()

            if let error {
                ErrorBanner(text: error)
            }

            if let user, user.roleValue != .admin {
                DangerButton(title: "Smazat účet") { isConfirmingDelete = true }
            }
        }
        .alert("Smazat účet \(user?.username ?? "")?", isPresented: $isConfirmingDelete) {
            Button("Zpět", role: .cancel) {}
            Button("Smazat", role: .destructive) { Task { await delete() } }
        } message: {
            Text("Účet se smaže i s údaji. Potvrzené lekce u trenérů a akce v sále zůstanou.")
        }
        .onAppear {
            if let user {
                role = user.role
                email = user.email ?? ""
                firstName = user.firstName ?? ""
                lastName = user.lastName ?? ""
                partner = user.partner?.username ?? ""
                children = (user.children ?? []).joined(separator: ", ")
                isClubMember = user.clubMember ?? false
                permissions = user.permissions ?? Permissions.preset(user.roleValue)
            }
        }
    }

    private func save() async {
        if !password.isEmpty && password.count < 8 {
            error = "Heslo musí mít aspoň 8 znaků."
            return
        }

        isSaving = true
        defer { isSaving = false }

        let name = user?.username ?? username.trimmingCharacters(in: .whitespaces)

        do {
            var messages: [String] = []

            // An existing account: its sections (PATCH); a new one gets the
            // preset with its password.
            if let user, user.roleValue != .admin,
               role != user.role || permissions != (user.permissions ?? Permissions.preset(user.roleValue)) {
                let response = try await API.send(
                    "PATCH",
                    "/api/admin-users",
                    body: [
                        "permissions": ["camps": permissions.camps, "hall": permissions.hall, "lessons": permissions.lessons, "news": permissions.news, "schedule": permissions.schedule, "stats": permissions.stats, "users": permissions.users],
                        "role": role,
                        "username": name,
                    ],
                    as: MessageResponse.self
                )
                messages.append(response.message ?? "Práva jsou uložená.")
            }

            if let user, let wasMember = user.clubMember, wasMember != isClubMember {
                let response = try await API.send(
                    "PATCH",
                    "/api/admin-users",
                    body: ["clubMember": isClubMember, "username": name],
                    as: MessageResponse.self
                )
                messages.append(response.message ?? "Označení je uložené.")
            }

            let wantedFirst = Self.tidy(firstName)
            let wantedLast = Self.tidy(lastName)
            if let user, wantedFirst != (user.firstName ?? "") || wantedLast != (user.lastName ?? "") {
                let response = try await API.send(
                    "PATCH",
                    "/api/admin-users",
                    body: ["firstName": wantedFirst, "lastName": wantedLast, "username": name],
                    as: MessageResponse.self
                )
                messages.append(response.message ?? "Jméno je uložené.")
            }

            let wantedEmail = email.trimmingCharacters(in: .whitespaces).lowercased()
            if let user, user.roleValue != .admin, wantedEmail != (user.email ?? "") {
                let response = try await API.send(
                    "PATCH",
                    "/api/admin-users",
                    body: ["email": wantedEmail, "username": name],
                    as: MessageResponse.self
                )
                messages.append(response.message ?? "E-mail je uložený.")
            }

            let currentPartner = user?.partner?.username ?? ""
            if user?.partnerAsked != nil, partner != currentPartner {
                // Apart first, then together with the other one.
                var steps: [String] = []
                if !currentPartner.isEmpty { steps.append("") }
                if !partner.isEmpty { steps.append(partner) }
                for wanted in steps {
                    let response = try await API.send(
                        "PATCH",
                        "/api/admin-users",
                        body: ["partner": wanted, "username": name],
                        as: MessageResponse.self
                    )
                    messages.append(response.message ?? "Pár je uložený.")
                }
            }

            let wantedChildren = Self.tidy(children)
            if let saved = user?.children, wantedChildren != saved.joined(separator: ", ") {
                let response = try await API.send(
                    "PATCH",
                    "/api/admin-users",
                    body: ["children": wantedChildren, "username": name],
                    as: MessageResponse.self
                )
                messages.append(response.message ?? "Děti jsou uložené.")
            }

            if user == nil || !password.isEmpty {
                var payload: [String: Any] = ["username": name]
                if user == nil { payload["role"] = role }
                if !password.isEmpty { payload["password"] = password }
                let response = try await API.send("POST", "/api/admin-users", body: payload, as: MessageResponse.self)
                messages.append(response.message ?? "Uloženo.")
            }

            if !messages.isEmpty { onDone(messages.joined(separator: " ")) }
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }

    // Like the server: single spaces, none around.
    private static func tidy(_ text: String) -> String {
        text.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    }

    private func sendLink(_ user: AdminUser) async {
        do {
            let response = try await API.send("POST", "/api/admin-users/odkaz", body: ["username": user.username], as: MessageResponse.self)
            linkMessage = response.message ?? "Odkaz je odeslaný."
        } catch {
            linkMessage = error.localizedDescription
        }
    }

    private func delete() async {
        guard let user else { return }

        do {
            let response = try await API.send("DELETE", "/api/admin-users", body: ["username": user.username], as: MessageResponse.self)
            onDone(response.message ?? "Účet je smazaný.")
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

// Whose partner the account is: found by name and put together on saving,
// without their request and confirmation.
private struct PartnerPicker: View {
    let user: AdminUser
    let users: [AdminUser]
    @Binding var partner: String
    @State private var query = ""

    private var chosenName: String {
        if let known = user.partner, known.username == partner { return known.name }
        return users.first { $0.username == partner }?.fullName ?? partner
    }

    private var asked: Set<String> { Set((user.partnerAsked ?? []).map(\.username)) }

    // Before anything is typed: those with a request that nobody confirmed.
    private var found: [AdminUser] {
        let words = query.split(separator: " ")
        let list = users.filter { other in
            guard other.username != user.username else { return false }
            if words.isEmpty { return asked.contains(other.username) }
            return words.allSatisfy { "\(other.fullName) \(other.username)".localizedStandardContains($0) }
        }
        return Array(list.sorted { ($0.lastName ?? "").localizedCompare($1.lastName ?? "") == .orderedAscending }.prefix(8))
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            CardHead(title: "Partner / partnerka")
            if !partner.isEmpty {
                InfoLine(label: "V páru", value: chosenName)
                Button("Rozpojit") { partner = "" }
                    .buttonStyle(SecondaryButtonStyle())
                if partner != user.partner?.username {
                    FieldNote(text: "Spojí se po uložení.")
                }
            } else {
                if let known = user.partner {
                    FieldNote(text: "Po uložení se rozpojí: \(known.name). Přestanou vidět lekce toho druhého a společný deník.")
                }
                FieldBox(label: "Najít partnera") {
                    TextField("Jméno nebo příjmení", text: $query)
                        .autocorrectionDisabled()
                }
                ForEach(found) { other in
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(other.fullName).font(.body.weight(.semibold)).foregroundStyle(Theme.ink)
                            Text(detail(other)).font(.caption).foregroundStyle(Theme.inkMuted)
                        }
                        Spacer()
                        if isFree(other) {
                            Button("Spárovat") {
                                partner = other.username
                                query = ""
                            }
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Theme.accent)
                            .buttonStyle(.plain)
                            .frame(minHeight: 44)
                        }
                    }
                }
                if found.isEmpty && !query.isEmpty { FieldNote(text: "Takový účet tu není.") }
                FieldNote(text: "Nikdo nic nepotvrzuje. Oba pak vidí lekce toho druhého a mají společný tréninkový deník.")
            }
        }
        .card()
    }

    private func isFree(_ other: AdminUser) -> Bool {
        other.partner == nil || other.partner?.username == user.username
    }

    private func detail(_ other: AdminUser) -> String {
        if !isFree(other), let theirs = other.partner { return "už je v páru: \(theirs.name)" }
        return asked.contains(other.username) ? "žádost čeká na potvrzení" : other.username
    }
}

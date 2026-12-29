import SwiftUI
import UIKit

// The sign-in's name and password. A UIKit field, because saved passwords fill
// both fields at once and SwiftUI's own field forgets the text put into the one
// that is not being edited: tapping the name then filled only the name.
struct CredentialField: UIViewRepresentable {
    enum Kind { case username, password }

    let kind: Kind
    let placeholder: String
    @Binding var text: String
    var showsPassword = false
    // Set to true to move the keyboard here; the field sets it back.
    @Binding var takesFocus: Bool
    let onSubmit: () -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> FilledTextField {
        let field = FilledTextField()
        field.delegate = context.coordinator
        field.placeholder = placeholder
        field.font = .preferredFont(forTextStyle: .body)
        field.adjustsFontForContentSizeCategory = true
        field.textColor = UIColor(Theme.ink)
        field.autocapitalizationType = .none
        field.autocorrectionType = .no
        field.spellCheckingType = .no
        field.textContentType = kind == .username ? .username : .password
        field.isSecureTextEntry = kind == .password
        field.returnKeyType = kind == .username ? .next : .go
        field.accessibilityLabel = kind == .username ? "Přihlašovací jméno" : "Heslo"
        field.setContentHuggingPriority(.defaultLow, for: .horizontal)
        field.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)
        field.setContentHuggingPriority(.required, for: .vertical)
        field.addTarget(context.coordinator, action: #selector(Coordinator.edited(_:)), for: .editingChanged)
        // Text put in from outside (a saved password) without editing the field.
        field.onFill = { [weak coordinator = context.coordinator] text in coordinator?.filled(text) }
        return field
    }

    func updateUIView(_ field: FilledTextField, context: Context) {
        let coordinator = context.coordinator
        coordinator.parent = self

        // Only what the app itself changed; never the older value over a fill.
        if coordinator.known != text {
            coordinator.known = text
            field.setQuietly(text)
        }

        let isSecure = kind == .password && !showsPassword
        if field.isSecureTextEntry != isSecure {
            field.isSecureTextEntry = isSecure
        }

        if takesFocus {
            DispatchQueue.main.async {
                field.becomeFirstResponder()
                takesFocus = false
            }
        }
    }

    final class Coordinator: NSObject, UITextFieldDelegate {
        var parent: CredentialField
        // The value the binding had or was given last.
        var known: String

        init(_ parent: CredentialField) {
            self.parent = parent
            known = ""
        }

        @objc func edited(_ field: UITextField) {
            pass(field.text ?? "")
        }

        func filled(_ text: String) {
            DispatchQueue.main.async { self.pass(text) }
        }

        private func pass(_ text: String) {
            guard text != parent.text else { return }
            known = text
            parent.text = text
        }

        func textFieldShouldReturn(_ field: UITextField) -> Bool {
            parent.onSubmit()
            return false
        }
    }
}

final class FilledTextField: UITextField {
    var onFill: ((String) -> Void)?
    private var isQuiet = false

    override var text: String? {
        didSet {
            if !isQuiet { onFill?(text ?? "") }
        }
    }

    func setQuietly(_ value: String) {
        isQuiet = true
        text = value
        isQuiet = false
    }
}

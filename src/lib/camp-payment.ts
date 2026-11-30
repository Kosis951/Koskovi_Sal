import QRCode from "qrcode";
import { paymentQrText, type Camp, type CampRegistration } from "@/lib/camps";

export type CampPayment = {
  account: string;
  amount: number;
  message: string;
  // The last day to pay, and how else.
  payBy?: string;
  payNote: string;
  // The payment QR code as SVG, and the text in it.
  qrSvg: string;
  qrText: string;
  variableSymbol: string;
};

// How to pay for a registration; null when there is nothing to pay.
export async function paymentOf(camp: Camp, registration: CampRegistration): Promise<CampPayment | null> {
  // After cancelling it, only the fee.
  const amount = registration.cancelledAt ? registration.cancelFee : registration.amount;
  const message = `${registration.cancelledAt ? "Storno " : ""}${camp.title} ${registration.firstName} ${registration.lastName}`;
  const qrText =
    amount > 0 && !registration.isAmountOpen && !(registration.cancelledAt && registration.paidAt)
      ? paymentQrText({
          account: camp.account,
          amount,
          message,
          variableSymbol: registration.variableSymbol,
        })
      : null;

  if (!qrText) {
    return null;
  }

  return {
    account: camp.account,
    amount,
    message,
    payBy: registration.cancelledAt ? undefined : camp.payBy,
    payNote: camp.payNote,
    qrSvg: await QRCode.toString(qrText, {
      color: { dark: "#003758", light: "#ffffff" },
      errorCorrectionLevel: "M",
      margin: 2,
      type: "svg",
    }),
    qrText,
    variableSymbol: registration.variableSymbol,
  };
}

import QRCode from "qrcode";
import { paymentQrText, type Camp, type CampRegistration } from "@/lib/camps";

export type CampPayment = {
  account: string;
  amount: number;
  message: string;
  // The payment QR code as SVG, and the text in it.
  qrSvg: string;
  qrText: string;
  variableSymbol: string;
};

// How to pay for a registration; null when there is nothing to pay.
export async function paymentOf(camp: Camp, registration: CampRegistration): Promise<CampPayment | null> {
  const message = `${camp.title} ${registration.firstName} ${registration.lastName}`;
  const qrText =
    registration.amount > 0 && !registration.isAmountOpen && !registration.cancelledAt
      ? paymentQrText({
          account: camp.account,
          amount: registration.amount,
          message,
          variableSymbol: registration.variableSymbol,
        })
      : null;

  if (!qrText) {
    return null;
  }

  return {
    account: camp.account,
    amount: registration.amount,
    message,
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

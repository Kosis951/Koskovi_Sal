import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api-auth";
import { normalizeUsername } from "@/lib/auth";
import { marketApi, marketPath } from "@/lib/lesson-market";
import {
  changeMarketOffer, marketBoard, publishMarketOffer, requestMarketOffer, setMarketFollow,
} from "@/lib/lesson-market-db";
import { getDisplayName } from "@/lib/lessons-auth";
import { getTrainerList, maxPartnerNameLength } from "@/lib/lessons-db";
import { isPushConfigured, marketBrowserEnabled, parseSubscription, sendMarketToUsers, setMarketBrowser } from "@/lib/push";
import { can } from "@/lib/permissions";
import { isRateLimited } from "@/lib/simple-rate-limit";

export const dynamic = "force-dynamic";
const noCache = { "Cache-Control": "no-store" };

function failure(message: string, status = 400) {
  return NextResponse.json({ message }, { status, headers: noCache });
}

function identifier(value: unknown) {
  return typeof value === "string" && value.length > 0 && value.length <= 100 ? value : null;
}

export async function GET() {
  const { access, error } = await requireSession();
  if (error) return error;
  if (!can.seeLessons(access)) return failure("Tento účet nemá přístup k burze lekcí.", 403);
  return NextResponse.json(marketBoard(access.username, await getTrainerList(access)), { headers: noCache });
}

export async function POST(request: Request) {
  const { access, error } = await requireSession();
  if (error) return error;
  if (!can.seeLessons(access)) return failure("Tento účet nemá přístup k burze lekcí.", 403);

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = body?.action;
  const actor = access.username;

  if (action === "browserStatus" || action === "browserEnable" || action === "browserDisable") {
    const subscription = parseSubscription(body?.subscription);
    if (!subscription) return failure("Neplatné přihlášení k upozorněním.");
    if (action === "browserStatus") {
      return NextResponse.json({ enabled: marketBrowserEnabled(subscription, actor) }, { headers: noCache });
    }
    if (action === "browserEnable" && !isPushConfigured()) return failure("Upozornění nejsou na serveru zapnutá.", 503);
    const enabled = action === "browserEnable";
    if (!setMarketBrowser(subscription, actor, enabled)) return failure("Kapacita upozornění je plná.", 507);
    return NextResponse.json({ enabled }, { headers: noCache });
  }

  const trainers = new Map((await getTrainerList(access)).map(({ trainer, name }) => [normalizeUsername(trainer), name]));
  const id = identifier(body?.id);
  const lessonId = identifier(body?.lessonId);

  if (action === "follow") {
    const trainer = identifier(body?.trainer);
    const enabled = body?.enabled;
    if (!trainer || !trainers.has(trainer) || typeof enabled !== "boolean") return failure("Vyber dostupného trenéra.");
    setMarketFollow(actor, trainer, enabled);
    return NextResponse.json({ message: enabled ? "Trenér je sledovaný." : "Sledování je vypnuté." }, { headers: noCache });
  }

  let result: ReturnType<typeof publishMarketOffer>;
  if (action === "publish") {
    const kind = body?.kind;
    const price = body?.price ?? null;
    if (!lessonId || (kind !== "swap" && kind !== "transfer") ||
        (price !== null && (kind !== "transfer" || typeof price !== "number" || !Number.isSafeInteger(price) || price <= 0))) {
      return failure("Vyber lekci, druh nabídky a případně zadej cenu v celých korunách.");
    }
    if (isRateLimited(`lesson-market-publish:${normalizeUsername(actor)}`, 15, 60 * 60 * 1000)) {
      return failure("Příliš mnoho nových nabídek. Zkus to později.", 429);
    }
    result = publishMarketOffer(actor, trainers, lessonId, kind, price);
  } else if (action === "request" && id) {
    const partner = typeof body?.partner === "string" ? body.partner.replace(/\s+/g, " ").trim() : "";
    if (partner.length > maxPartnerNameLength) return failure(`Jméno partnera může mít nejvýš ${maxPartnerNameLength} znaků.`);
    result = requestMarketOffer({ actor, actorName: getDisplayName(actor), id, lessonId, partner: partner || null, trainers });
  } else if (id && (action === "accept" || action === "decline" || action === "withdraw" || action === "cancel")) {
    result = changeMarketOffer({ actor, action, id, requestId: identifier(body?.requestId), trainers });
  } else {
    return failure("Neplatná akce v burze lekcí.");
  }

  if ("error" in result) return failure(result.error, result.status);
  if (result.notify) {
    const { users, title, body } = result.notify;
    void sendMarketToUsers(users, { title, body, url: marketPath })
      .catch((cause) => console.error(`[push] ${marketApi}:`, cause));
  }

  return NextResponse.json({ message: result.message }, { headers: noCache });
}

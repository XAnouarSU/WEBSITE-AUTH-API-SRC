import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { query } from "@/lib/db";
import { sendTelegramText, sendTelegramDocument, buildLogDocument } from "@/lib/telegram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a).digest();
  const hb = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export async function POST(request: NextRequest) {
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET ?? "").trim();
  const received = request.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || !safeEqual(received, secret)) {
    return new NextResponse("unauthorized", { status: 401 });
  }

  let update: any;
  try {
    update = await request.json();
  } catch {
    return NextResponse.json({ ok: true });
  }

  const callback = update?.callback_query;
  if (callback?.data?.startsWith("APPROVE:")) {
    const requestId = callback.data.slice("APPROVE:".length);
    try {
      await query(
        "UPDATE login_requests SET status = 'confirmed' WHERE id = $1 AND status = 'pending'",
        [requestId],
      );

      const row = await query<{ dossier: any; phone: string; created_at: string }>(
        "SELECT dossier, phone, created_at FROM login_requests WHERE id = $1",
        [requestId],
      );

      if (row.rows[0]) {
        const r = row.rows[0];
        await sendTelegramDocument(
          `recbrows_approved_${requestId.slice(0, 8)}.log.md`,
          buildLogDocument("Approved Login", {
            request_id: requestId,
            phone: r.phone,
            requested_at: r.created_at,
            approved_at: new Date().toISOString(),
            dossier: r.dossier,
          }),
          "Approved login dossier",
        );
      }

      await sendTelegramText(`✅ Login approved — request ${requestId.slice(0, 8)}`);

      const botToken = (process.env.TELEGRAM_BOT_TOKEN ?? "").trim();
      await fetch(`https://api.telegram.org/bot${botToken}/answerCallbackQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callback_query_id: callback.id, text: "Approved ✅" }),
      });
    } catch {}
  }

  return NextResponse.json({ ok: true });
}

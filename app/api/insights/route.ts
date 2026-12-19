import { NextResponse } from "next/server";
import { assistantRequest } from "@/lib/ai/assistant";
import { generateReminder, readInsightInputs, refreshInsight } from "@/lib/ai/runtime";
import { boundedJson } from "@/lib/ai/transport";
import { groupDebts, readGroupLedger } from "@/lib/supabase/ledger";
import { createClient } from "@/lib/supabase/server";
import { isAllowedAppOrigin } from "@/lib/supabase/config";

const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function POST(request: Request) {
  if (!isAllowedAppOrigin(request.headers.get("origin"))) return json({ error: "Запрос отклонён." }, 403);
  try {
    const supabase = await createClient();
    const { data } = await supabase.auth.getClaims();
    const userId = data?.claims.sub;
    if (!userId) return json({ error: "Войдите в SplitFlow." }, 401);
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return json({ error: "Некорректный формат запроса." }, 400);
    }
    const payload = await boundedJson(request, 1024).catch(() => null);
    const parsed = assistantRequest.safeParse(payload);
    if (!parsed.success) return json({ error: "Некорректный запрос." }, 400);
    const input = parsed.data;
    const ledger = await readGroupLedger(supabase, input.groupId);
    if (!ledger || !ledger.members.some((member) => member.id === userId)) {
      return json({ error: "Группа не найдена." }, 404);
    }
    if (input.type === "remind") {
      const debt = groupDebts(ledger).transfers.find((item) => item.toUserId === userId && item.fromUserId === input.debtorId);
      if (!debt) return json({ error: "Задолженность изменилась. Обновите страницу." }, 409);
      const name = ledger.members.find((member) => member.id === debt.fromUserId)?.name ?? "";
      return json(await generateReminder(input.groupId, input.tone, name, debt.amountMinor));
    }
    const reading = await readInsightInputs(supabase, input.groupId, ledger);
    return json({ insight: await refreshInsight(reading) });
  } catch {
    return json({ error: "Не удалось подготовить результат. Повторите попытку." }, 503);
  }
}

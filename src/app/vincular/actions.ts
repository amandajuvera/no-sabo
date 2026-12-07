"use server";

import { redirect } from "next/navigation";
import { approveLink, normalizeCode } from "@/lib/devices";
import { requireUser } from "@/lib/session";

export async function approveLinkAction(form: FormData) {
  const user = await requireUser();
  const code = normalizeCode(String(form.get("code") ?? ""));
  if (!code) redirect("/vincular?error=codigo");
  const ok = await approveLink(code, user.id);
  redirect(ok ? "/vincular?listo=1" : `/vincular?code=${encodeURIComponent(code)}&error=vencido`);
}

export async function enterCodeAction(form: FormData) {
  const code = normalizeCode(String(form.get("code") ?? ""));
  redirect(code ? `/vincular?code=${encodeURIComponent(code)}` : "/vincular?error=codigo");
}

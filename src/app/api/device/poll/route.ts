// The Mac app checks whether the person approved the link yet
import { pollLink } from "@/lib/devices";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code") ?? "";
  const secret = url.searchParams.get("secret") ?? "";
  if (!code || !secret) return Response.json({ status: "expired" }, { status: 400 });
  return Response.json(await pollLink(code, secret), { headers: { "cache-control": "no-store" } });
}

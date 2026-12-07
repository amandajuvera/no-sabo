// The Mac app asks for a link code to show the person
import { z } from "zod";
import { startLink } from "@/lib/devices";

const Body = z.object({ deviceName: z.string().max(200).default("Mac") });

export async function POST(req: Request) {
  const body = Body.safeParse(await req.json().catch(() => ({})));
  const { code, pollSecret, expiresInSeconds } = await startLink(body.success ? body.data.deviceName : "Mac");
  const origin = new URL(req.url).origin;
  return Response.json({
    code,
    pollSecret,
    expiresInSeconds,
    verifyUrl: `${origin}/vincular?code=${encodeURIComponent(code)}`,
  });
}

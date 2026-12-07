// The Mac app checks its link still works (and shows who it's signed in as)
import { deviceFromRequest } from "@/lib/devices";

export async function GET(req: Request) {
  const row = await deviceFromRequest(req);
  if (!row) return Response.json({ error: "Esta Mac ya no está conectada." }, { status: 401 });
  return Response.json({ email: row.user.email, name: row.user.displayName, device: row.device.name });
}

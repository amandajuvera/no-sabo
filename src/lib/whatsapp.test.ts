import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseWhatsApp, stampToIso } from "./whatsapp";

test("parses the sample iPhone export", () => {
  const text = readFileSync("fixtures/sample_chat.txt", "utf8");
  const r = parseWhatsApp(text);
  assert.deepEqual(r.senders, ["Amanda", "Mamá"]);
  // encryption notice + 2 "image omitted" are skipped
  assert.equal(r.skipped, 3);
  assert.equal(r.messages[0].body, "Buenos días mija ☀️ ya despertaste?");
  assert.equal(r.messages[0].sentAt, "2026-11-16T08:02:11");
  // multi-line message stays one message
  const recipe = r.messages.find((m) => m.body.startsWith("Necesitas maíz"));
  assert.ok(recipe?.body.includes("\nLo demás te explico por teléfono"));
  // PM conversion
  assert.ok(r.messages.some((m) => m.sentAt === "2026-11-16T12:15:22"));
  assert.ok(r.messages.some((m) => m.sentAt === "2026-11-18T18:30:21"));
});

test("parses Android format with narrow no-break space and 24h", () => {
  const text = [
    "16/11/2026, 20:15 - Mamá: Hola mija",
    "16/11/2026, 20:16 - Amanda: <Media omitted>",
    "16/11/2026, 20:17 - Amanda: hola ma",
    "segunda línea",
  ].join("\n");
  const r = parseWhatsApp(text);
  assert.equal(r.messages.length, 2);
  assert.equal(r.messages[0].sentAt, "2026-11-16T20:15:00");
  assert.equal(r.messages[1].body, "hola ma\nsegunda línea");
  assert.equal(r.skipped, 1);

  const us = parseWhatsApp("11/16/26, 8:02 PM - Amanda: hi");
  assert.equal(us.messages[0].sentAt, "2026-11-16T20:02:00");
});

test("stampToIso", () => {
  assert.equal(stampToIso("11/16/26, 8:40:52 AM"), "2026-11-16T08:40:52");
  assert.equal(stampToIso("11/22/26, 12:30:02 AM"), "2026-11-22T00:30:02");
});

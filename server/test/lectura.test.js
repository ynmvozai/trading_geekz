// v4.46 · Lectura tipo Copilot: estructura (BOS/CHoCH), FVG sin llenar, OB, confluencias, zonas y comando.
import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../src/store.js";
openStore(":memory:");
const L = await import("../src/lectura.js");
const H = 3600000;

// Baja 120 velas, luego sube 120 con huecos (FVG alcistas).
function serie() {
  const K = []; let prev = 200;
  for (let i = 0; i < 260; i++) {
    const base = i < 130 ? 200 - i * 0.5 : 135 + (i - 130) * 1.2, p = base + 3 * Math.sin(i / 2.5) + (i >= 130 && i % 15 === 0 ? 4 : 0);
    const o = prev; prev = p;
    K.push([i * H, o, Math.max(o, p) + 0.3, Math.min(o, p) - 0.3, p, 100 + (i >= 130 ? 50 : 0)]);
  }
  return K;
}

test("estructura: detecta la vuelta al alza (CHoCH) y tendencia alcista al final", () => {
  const s = L.structure(serie());
  assert.equal(s.trend, 1);
  assert.ok(s.ev && s.ev.dir === 1);
});

test("FVG sin llenar y OB debajo del precio en subida", () => {
  const K = serie(), F = L.fvgs(K);
  assert.ok(F.some((z) => z.side === 1));
  const r = L.lectura(K, { K4: K, D: [[0, 1, 300, 100, 1], [0, 1, 260, 150, 1]], W: [[0, 1, 400, 50, 1], [0, 1, 350, 90, 1]] });
  assert.match(r.verdict, /ALCISTA|alcista/);
  assert.ok(r.demand.length >= 1 && r.demand.every((z) => z.top < r.last));
  assert.ok(r.liqUp && r.liqUp.px > r.last);
  assert.equal(r.S.length, 8);
  const txt = L.lecturaText("XAU", "1h", r);
  assert.match(txt, /Veredicto/); assert.match(txt, /Zonas de compra/);
});

test("comando lectura: solo responde a 'lectura …'", () => {
  assert.equal(L.lecturaCommand("hoy oro en venta"), null);
  assert.equal(L.lecturaCommand("lecturas"), null);
  assert.ok(L.lecturaCommand("lectura oro 4h") instanceof Promise);
});

test("horario de publicación: 9:00 ET entre semana y 9:30 PM PR dom–jue", () => {
  assert.match(L.lecturaDue(Date.parse("2026-12-01T14:02:00Z")) || "", /^NY 2026-12-01/); // 9:02 ET martes
  assert.equal(L.lecturaDue(Date.parse("2026-12-02T01:31:00Z")), null); // 9:31 PM PR martes: v4.54 ya no sale de noche
  assert.equal(L.lecturaDue(Date.parse("2026-12-05T14:02:00Z")), null); // sábado
});

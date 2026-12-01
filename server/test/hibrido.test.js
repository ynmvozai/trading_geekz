// v4.44 · Híbrido: sesiones, plan del día, entradas solo a favor, sumas solo ganando, stop común y límites.
import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../src/store.js";
openStore(":memory:");
const H = await import("../src/hibrido.js");
const M5 = 300000, MIN = 60000;

test("sesiones: NY 9:30 ET con y sin horario de verano, 10 PM de PR, fines de semana", () => {
  const ny = H.sessionAt(Date.parse("2026-12-01T15:00:00Z")); // 10:00 ET martes (invierno)
  assert.equal(ny.name, "NY"); assert.equal(new Date(ny.start).toISOString(), "2026-12-01T14:30:00.000Z");
  const nyV = H.sessionAt(Date.parse("2026-07-15T14:00:00Z")); // 10:00 ET (verano)
  assert.equal(new Date(nyV.start).toISOString(), "2026-07-15T13:30:00.000Z");
  const pm = H.sessionAt(Date.parse("2026-12-02T03:30:00Z")); // 11:30 PM PR martes 1 dic
  assert.equal(pm.name, "10PM"); assert.equal(pm.key, "10PM 2026-12-01");
  assert.equal(H.sessionAt(Date.parse("2026-12-05T15:00:00Z")), null); // sábado
  assert.equal(H.sessionAt(Date.parse("2026-12-05T03:00:00Z")), null); // viernes 11 PM PR
});

test("el plan vence a la 1:00 AM de PR", () => {
  const t = Date.parse("2026-12-01T12:00:00Z"); // 8:00 AM PR
  assert.equal(new Date(H.planExpiry(t)).toISOString(), "2026-12-02T05:00:00.000Z");
});

// Sesión sintética: 36 velas de 5 min (3 h) + 8 previas.
const win = { start: 0 + 10 * M5, end: 10 * M5 + 180 * MIN };
function bars(fn) { const K = []; for (let i = 0; i < 46; i++) { const c = fn(i); K.push([i * M5, c.o, c.h, c.l, c.c]); } return K; }
const plan = (dir, x = {}) => [{ t: 0, until: 1e13, dir, ...x }];

test("no entra en los primeros 45 min ni en contra de la dirección", () => {
  const K = bars((i) => { const p = 100 + i * 0.05; return { o: p - 0.02, h: p + 0.02, l: p - 0.03, c: p }; }); // sube siempre
  const s = H.simulate(plan(-1), K, win, "BTC");
  assert.equal(s.ev.filter((e) => e.type === "entrada").length, 0);
  const b = H.simulate(plan(1), K, win, "BTC"), first = b.ev.find((e) => e.type === "entrada");
  assert.ok(first && first.t >= win.start + 45 * MIN);
});

test("suma solo cuando va ganando, máximo 3, stop común sube y cierra al fin de sesión", () => {
  const K = bars((i) => { const p = 100 + i * 0.05; return { o: p - 0.02, h: p + 0.02, l: p - 0.03, c: p }; });
  const s = H.simulate(plan(1), K, win, "BTC");
  const n = s.ev.filter((e) => e.type === "entrada" || e.type === "suma").length;
  assert.ok(n >= 2 && n <= 3, "entradas " + n);
  const stops = s.ev.filter((e) => e.type !== "cierre").map((e) => e.stop ?? e.px);
  for (let i = 1; i < stops.length; i++) assert.ok(stops[i] >= stops[i - 1] - 1e-9);
  assert.equal(s.closed.length, n); assert.ok(s.closed.every((c) => c.why === "fin de sesión" && c.rb > 0));
});

test("stop común cierra todo; meta cierra todo; cambio de plan cierra", () => {
  const K = bars((i) => { const p = i < 30 ? 100 + i * 0.05 : 101.5 - (i - 30) * 0.5; return { o: p - 0.02, h: p + 0.02, l: p - 0.03, c: p }; });
  const s = H.simulate(plan(1), K, win, "BTC");
  assert.ok(s.closed.length >= 1 && s.closed.every((c) => c.why === "stop"));
  const m = H.simulate(plan(1, { meta: 101.4 }), K, win, "BTC");
  assert.ok(m.closed.some((c) => c.why === "meta" && c.exit === 101.4));
  const ch = H.simulate([{ t: 0, until: 25 * M5, dir: 1 }, { t: 25 * M5, until: 1e13, dir: 0 }], K, win, "BTC");
  assert.ok(ch.closed.length && ch.closed.every((c) => c.why === "cambio de plan"));
});

test("zona: no entra hasta que el precio la toca", () => {
  const K = bars((i) => { const p = 100 + i * 0.05; return { o: p - 0.02, h: p + 0.02, l: p - 0.03, c: p }; });
  const s = H.simulate(plan(1, { zlo: 50, zhi: 60 }), K, win, "BTC");
  assert.equal(s.ev.length, 0);
});

test("comandos hb", () => {
  const now = Date.parse("2026-12-01T12:00:00Z");
  assert.match(H.hbCommand("hb venta oro meta 4,120 zona 4180 4195", now), /VENTA.*meta 4,120.*4,180–4,195/s);
  assert.match(H.hbCommand("hb estado", now + M5 * 2), /Oro: VENTA/);
  assert.match(H.hbCommand("hb nada oro", now), /sin dirección/);
  assert.match(H.hbCommand("hb compra btc", now), /COMPRA/);
  assert.match(H.hbCommand("hb ayuda"), /háblale normal/);
  assert.equal(H.hbCommand("hola"), null);
});

test("lenguaje normal: dirección, meta, zona y preguntas que no cuentan", () => {
  let r = H.hbNatural("hoy oro en venta, meta 4,120");
  assert.equal(r.sym, "XAU"); assert.equal(r.dir, -1); assert.equal(r.opts.meta, 4120);
  r = H.hbNatural("voy largo en btc zona 96000 a 96500");
  assert.equal(r.sym, "BTC"); assert.equal(r.dir, 1); assert.equal(r.opts.zlo, 96000); assert.equal(r.opts.zhi, 96500);
  r = H.hbNatural("no operes oro hoy"); assert.equal(r.dir, 0);
  r = H.hbNatural("cierra oro"); assert.equal(r.dir, 0);
  assert.equal(H.hbNatural("el oro va a bajar?"), null);
  assert.equal(H.hbNatural("qué ves en btc bajista"), null);
  assert.equal(H.hbNatural("zonas oro"), null);
  assert.equal(H.hbNatural("oro para hoy"), null);
  assert.equal(H.hbNatural("oro compra o venta"), null);
  assert.equal(H.hbNatural("cómo va el mercado"), null);
});

// v4.47 · Radar NY: niveles diario/semanal, barrido, OB, OB+FVG, OB+volumen, ventana de NY y texto.
import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../src/store.js";
openStore(":memory:");
const R = await import("../src/radarny.js");
const Q = 900000;
const NOW = Date.UTC(2026, 11, 15, 15, 0);   // martes 15 dic 2026, 10:00 AM en Nueva York (EST)

// Serie de 15 min: base entre ~96 y ~104; día anterior con mínimo 90 y máximo ~105; hoy una caída que barre 90 y rebota con OB + FVG + volumen.
function serie({ gap = true, spike = true, noFvg = false } = {}) {
  const start = Date.UTC(2026, 11, 1, 5, 0), lastT = NOW - Q, K = [];
  const n = (lastT - start) / Q + 1, custom = 19;
  for (let i = 0; i < n - custom; i++) {
    const t = start + i * Q, c = 100 + 4 * Math.sin(i / 7), o = 100 + 4 * Math.sin((i - 1) / 7);
    K.push([t, o, Math.max(o, c) + 0.3, Math.min(o, c) - 0.3, c, 100]);
  }
  // mínimo del día anterior (lunes 14 dic) = 90
  const pd = K.findIndex((k) => k[0] >= Date.UTC(2026, 11, 14, 12, 0)); K[pd][3] = 90;
  const t0 = start + (n - custom) * Q; let j = 0; const add = (o, h, l, c, v = 100) => K.push([t0 + j++ * Q, o, h, l, c, v]);
  for (let i = 0; i < 13; i++) { const o = 100 - i * 0.8, c = o - 0.6; add(o, o + 0.2, c - 0.2, c); }   // escalera bajista
  add(91, 91.1, 89, 90.5);                                                                          // vela que barre 90 (OB)
  add(90.5, 95.2, 90.4, 95, spike ? 300 : 100);                                                     // impulso 1 (vela siguiente al OB)
  add(95, 101.2, noFvg ? 90.9 : 94.9, 101);                                                                        // impulso 2
  add(101, 107.2, gap ? 100.5 : 94.5, 107);                                                         // impulso 3 (rompe estructura, deja FVG)
  add(107, 107.3, 100.9, 106.8); add(106.8, 107, 100.8, 106.5);
  return K;
}

test("niveles: mínimo/máximo del día anterior y de la semana pasada", () => {
  const { levels, band } = R.levelsOf(serie(), NOW), by = Object.fromEntries(levels.map((l) => [l.id, l.px]));
  assert.equal(by["D-"], 90);
  assert.ok(by["D+"] > 103 && by["D+"] < 106);
  assert.ok(by["W+"] && by["W-"], "semana pasada disponible");
  assert.ok(band > 0);
});

test("mínimo diario: barrido + OB alcista + FVG + volumen", () => {
  const r = R.analyze(serie(), NOW), it = r.items.find((i) => i.lv.id === "D-");
  assert.ok(it.touched && it.active);
  assert.ok(it.sweep && it.sweep.wick === 89 && it.sweep.close === 90.5);
  assert.ok(it.setup && it.setup.ob.side === 1);
  assert.ok(it.setup.fvg && it.setup.fvg.side === 1);
  assert.ok(it.setup.vol && it.setup.vol.rel >= 1.5);
});

test("sin vela de volumen o sin hueco: el OB queda pero sin esos componentes", () => {
  const a = R.analyze(serie({ spike: false }), NOW).items.find((i) => i.lv.id === "D-");
  assert.ok(a.setup && !a.setup.vol && a.setup.fvg);
  const b = R.analyze(serie({ noFvg: true, gap: false }), NOW).items.find((i) => i.lv.id === "D-");
  assert.ok(b.setup && !b.setup.fvg);
});

test("espejo: alto diario con barrido y OB bajista", () => {
  const K = serie().map(([t, o, h, l, c, v]) => [t, 200 - o, 200 - l, 200 - h, 200 - c, v]);
  const it = R.analyze(K, NOW).items.find((i) => i.lv.id === "D+");
  assert.equal(it.lv.px, 110);
  assert.ok(it.sweep && it.setup && it.setup.ob.side === -1 && it.setup.fvg && it.setup.vol);
});

test("precio lejos de los niveles: no hay aviso", () => {
  const K = serie().slice(0, -19);   // antes de la caída, el precio anda a mitad de rango
  const r = R.analyze(K, NOW);
  assert.ok(r.items.every((i) => !i.active));
});

test("ventana: 7:00 AM–12:30 PM ET, lunes a viernes", () => {
  assert.equal(R.inWindow(Date.UTC(2026, 11, 15, 15, 0)), true);    // 10:00 ET
  assert.equal(R.inWindow(Date.UTC(2026, 11, 15, 12, 0)), true);    // 7:00 ET
  assert.equal(R.inWindow(Date.UTC(2026, 11, 15, 11, 59)), false);  // 6:59 ET
  assert.equal(R.inWindow(Date.UTC(2026, 11, 15, 17, 30)), false);  // 12:30 ET
  assert.equal(R.inWindow(Date.UTC(2026, 11, 12, 15, 0)), false);   // sábado
  assert.equal(R.inWindow(Date.UTC(2026, 6, 15, 12, 0)), true);     // verano: 8:00 ET (EDT)
});

test("texto: estado y alerta en español con nivel, barrido, OB, FVG y volumen", () => {
  const r = R.analyze(serie(), NOW), it = r.items.find((i) => i.lv.id === "D-");
  const a = R.alertText("NQ", it, r.p);
  assert.match(a, /Nasdaq en el mínimo diario/);
  assert.match(a, /Barrido de liquidez/); assert.match(a, /OB alcista/); assert.match(a, /FVG sin llenar/); assert.match(a, /× el volumen/);
  assert.match(a, /no señal/);
  const s = R.statusText({ NQ: r, YM: { err: "sin red" } }, "T");
  assert.match(s, /tocó mínimo diario \(ayer\) 90 hace/); assert.match(s, /Dow · sin dato/); assert.match(s, /OB alcista/);
  assert.doesNotMatch(a + s, /\bAI\b|\bIA\b/);
});

test("comando: radar reconoce variantes y deja pasar lo demás", async () => {
  assert.equal(R.radarCommand("lectura"), null);
  assert.equal(R.radarCommand("hola radar"), null);
  assert.match(await R.radarCommand("radar apagar", false), /Solo el dueño/);
  assert.match(await R.radarCommand("radar apagar", true), /apagado/);
  assert.match(await R.radarCommand("radar encender", true), /encendido/);
  assert.ok(R.radarCommand("radar ny nasdaq") instanceof Promise);
});

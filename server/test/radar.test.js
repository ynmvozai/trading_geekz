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

test("sesiones (hora de NY): Asia, Londres y Nueva York; nada fuera de ellas", () => {
  const id = (t) => (R.sessionOf(t) || {}).id || null;
  assert.equal(id(Date.UTC(2026, 11, 15, 15, 0)), "ny");        // mar 10:00 ET
  assert.equal(id(Date.UTC(2026, 11, 15, 12, 0)), "ny");        // 7:00 ET (la previa)
  assert.equal(id(Date.UTC(2026, 11, 15, 11, 0)), null);        // 6:00 ET
  assert.equal(id(Date.UTC(2026, 11, 15, 17, 30)), null);       // 12:30 ET
  assert.equal(id(Date.UTC(2026, 11, 15, 8, 0)), null);     // 3:00 ET (Londres apagada, v4.54)
  assert.equal(id(Date.UTC(2026, 11, 14, 2, 0)), null);       // (Asia apagada, v4.54) dom 13 dic 9:00 PM ET
  assert.equal(id(Date.UTC(2026, 11, 19, 2, 0)), null);         // vie 18 dic 9:00 PM ET: Asia no abre
  assert.equal(id(Date.UTC(2026, 11, 12, 15, 0)), null);        // sábado
  assert.equal(id(Date.UTC(2026, 6, 15, 12, 0)), "ny");         // verano: 8:00 EDT
  assert.equal(R.inWindow(Date.UTC(2026, 11, 15, 15, 0)), true);
  assert.equal(R.horaPR(Date.UTC(2026, 11, 15, 15, 0)), "11:00 AM");   // Puerto Rico es UTC-4 todo el año
});

test("órdenes grandes: solo cripto, ≥ $5M, a favor, dentro de la zona y de la última hora", () => {
  const lo = { lv: { id: "D-", side: "L", px: 90 } }, hi = { lv: { id: "D+", side: "H", px: 110 } }, band = 1.3;
  const o = (side, usd, price, min = 5) => ({ sym: "BTC", side, usd, price, t: NOW - min * 60000 });
  assert.equal(R.bigOrders("BTC", lo, band, NOW, [o("buy", 6e6, 90.5)]).usd, 6e6);
  assert.equal(R.bigOrders("BTC", lo, band, NOW, [o("sell", 9e6, 90.5)]), null);     // vendedora en un mínimo: no cuenta
  assert.equal(R.bigOrders("BTC", lo, band, NOW, [o("buy", 4.9e6, 90.5)]), null);    // menos de $5M
  assert.equal(R.bigOrders("BTC", lo, band, NOW, [o("buy", 6e6, 99)]), null);        // lejos de la zona
  assert.equal(R.bigOrders("BTC", lo, band, NOW, [o("buy", 6e6, 90.5, 90)]), null);  // hace más de una hora
  assert.equal(R.bigOrders("BTC", hi, band, NOW, [o("sell", 5e6, 109.8)]).side, "sell");
  assert.equal(R.bigOrders("XAU", lo, band, NOW, [{ ...o("buy", 6e6, 90.5), sym: "XAU" }]), null);   // oro no es cripto
  const t = R.aplusText("BTC", { lv: lo.lv, sweep: {}, setup: { fvg: {}, vol: {} } }, o("buy", 6.2e6, 90.5));
  assert.match(t, /A\+\+ Bitcoin · COMPRA/); assert.match(t, /Orden de compra de \$6\.2M ahí/); assert.equal(t.split("\n").length, 2);
});

test("texto: estado y alerta en español con nivel, barrido, OB, FVG y volumen", () => {
  const r = R.analyze(serie(), NOW), it = r.items.find((i) => i.lv.id === "D-");
  const a = R.alertText("NQ", it, r.p, NOW);
  assert.match(a, /Nasdaq · COMPRA\*\* en el \*\*mínimo de ayer\*\* \(90\)/);
  assert.match(a, /Barrido \+ OB \+ FVG \+ Volumen/); assert.equal(a.split("\n").length, 3);
  assert.match(a, /11:00 AM · Nueva York/);
  const s = R.statusText({ NQ: r, YM: { err: "sin red" } }, "T");
  assert.match(s, /Nasdaq [\d.,]+\*\* · /); assert.match(s, /Dow\*\* · sin dato/);
  assert.doesNotMatch(s, /COMPRA/);   // v4.55: el precio rebotó y ya está lejos del nivel
  const cerca = { ...r, items: r.items.map((i) => (i.active ? { ...i, close: true } : i)) };
  assert.match(R.statusText({ NQ: cerca }, "T"), /COMPRA: Barrido \+ OB/); assert.doesNotMatch(a + s, /CHoCH|no señal|–/);
  assert.doesNotMatch(a + s, /\bAI\b|\bIA\b/);
});

test("comando: radar reconoce variantes y deja pasar lo demás", async () => {
  assert.equal(R.radarCommand("lectura"), null);
  assert.equal(R.radarCommand("hola radar"), null);
  assert.match(await R.radarCommand("radar apagar", false), /Solo el dueño/);
  assert.match(await R.radarCommand("radar resumenes encender", true), /encendidos/);
  assert.match(await R.radarCommand("radar resúmenes apagar", true), /solo habla cuando el precio llega/);
  assert.match(await R.radarCommand("radar apagar", true), /apagado/);
  assert.match(await R.radarCommand("radar encender", true), /encendido/);
  assert.ok(R.radarCommand("radar ny nasdaq") instanceof Promise);
});

test("misma wallet: $3M o más netos en la zona (Hyperliquid) → A++; creadores de mercado y zonas lejanas no cuentan", async () => {
  const H = await import("../src/hyper.js");
  const st = new Map(), tr = (buyer, seller, usd, px, minAgo = 5) => H.hlTrade({ coin: "BTC", px: String(px), sz: String(usd / px), time: NOW - minAgo * 60000, users: [buyer, seller] }, st);
  tr("0xAAA", "0xM1", 1.2e6, 90.4, 20); tr("0xaaa", "0xM2", 1.1e6, 90.5, 10); tr("0xAAA", "0xM1", 0.9e6, 90.6, 3);   // la misma wallet compra 3.2M en tres tandas
  tr("0xMM", "0xZ", 4e6, 90.5, 8); tr("0xZ", "0xMM", 3.9e6, 90.5, 7);                                               // creador de mercado: compra y vende casi lo mismo
  tr("0xFAR", "0xQ", 5e6, 99, 5);                                                                                   // lejos del nivel
  tr("0xOLD", "0xQ", 5e6, 90.5, 80);                                                                                // hace más de una hora
  const r = R.analyze(serie(), NOW), lo = r.items.find((i) => i.lv.id === "D-"), hi = r.items.find((i) => i.lv.id === "D+");
  const w = R.walletBig("BTC", lo, r.band, NOW, st);
  assert.equal(w.wallet, "0xaaa"); assert.ok(Math.abs(w.usd - 3.2e6) < 1);
  assert.equal(R.walletBig("BTC", hi, r.band, NOW, st), null);
  assert.equal(R.walletBig("XAU", lo, r.band, NOW, st), null);
  assert.equal(H.walletFlow("SOL", "buy", 90, 5, NOW, st), null);
  const t = R.walletText("BTC", lo, w); assert.match(t, /A\+\+ Bitcoin · COMPRA/); assert.match(t, /Una wallet compró \$3\.2M ahí/);
  H.hlPrune(NOW + 3 * 3600000, st); assert.equal(st.size, 0);
});

test("cerca del nivel = una banda: a dos bandas ya no dice EN", () => {
  const K = serie(), r = R.analyze(K, NOW), lv = r.items[0].lv;
  const K2 = K.map((k) => k.slice()); K2[K2.length - 1][4] = lv.px + 1.5 * r.band;
  assert.equal(R.analyze(K2, NOW).items.find((i) => i.lv.id === lv.id).near, false);
  K2[K2.length - 1][4] = lv.px + 0.5 * r.band;
  assert.equal(R.analyze(K2, NOW).items.find((i) => i.lv.id === lv.id).near, true);
});

test("tablero de zonas: Dow, Oro y Nasdaq con la distancia en % a cada zona", () => {
  const r = R.analyze(serie(), NOW), t = R.zonesText({ NQ: r, YM: r, XAU: { err: "sin red" } }, "T");
  assert.match(t, /\*\*Dow /); assert.match(t, /\*\*Nasdaq /); assert.match(t, /Oro\*\* · sin dato/);
  assert.match(t, /mínimo semanal [\d.]+ · a \d+\.\d\d%/);
  assert.doesNotMatch(t, /de ayer/);   // v4.54: el diario ya no sale
  assert.ok((t.match(/%/g) || []).length >= 4);
  assert.ok(R.radarCommand("radar zonas") instanceof Promise);
});

test("mensual: alto y mínimo del mes pasado entran como zonas M+ y M−", () => {
  const D = []; for (let d = 1; d <= 30; d++) D.push(["2026-11-" + String(d).padStart(2, "0"), 100 + d, 80 - d]);
  D.push(["2026-12-01", 999, 1], ["2026-10-31", 999, 1]);
  const mo = R.monthOf(D, Date.UTC(2026, 11, 16, 15));
  assert.deepEqual(mo, { ym: "2026-11", h: 130, l: 50 });
  assert.equal(R.monthOf(D.slice(0, 5), Date.UTC(2026, 11, 16, 15)), null);   // pocos días: no se inventa
  const K = serie(); K.month = { ym: "2026-11", h: 130, l: 50 };
  const r = R.analyze(K, NOW), ids = r.items.map((i) => i.lv.id);
  assert.ok(ids.includes("M+") && ids.includes("M-"));
  assert.match(R.arriveText("XAU", r.items.find((i) => i.lv.id === "M-"), r.p, NOW), /tocó el \*\*mínimo mensual\*\*/);
});

test("v4.54: solo avisan los niveles semanales y mensuales", () => {
  const r = R.analyze(serie(), NOW);
  assert.ok(r.items.some((i) => i.lv.id[0] === "D"));   // el diario se calcula…
  assert.deepEqual([...new Set(r.items.filter(R.onLv).map((i) => i.lv.id[0]))].sort(), ["W"]);   // …pero no pasa el filtro
  const s = R.statusText({ NQ: r }, "T");
  assert.doesNotMatch(s, /de ayer/);
});

test("v4.54: silencio de noche y fin de semana; Radar solo en Nueva York", async () => {
  const U = await import("../src/util.js");
  const at = (iso) => Date.parse(iso);
  assert.equal(U.quietHours(at("2026-12-17T15:00:00Z")), false);   // jueves 10:00 AM NY
  assert.equal(U.quietHours(at("2026-12-17T11:30:00Z")), true);    // jueves 6:30 AM NY
  assert.equal(U.quietHours(at("2026-12-17T23:00:00Z")), true);    // jueves 6:00 PM NY
  assert.equal(U.quietHours(at("2026-12-19T16:00:00Z")), true);    // sábado
  assert.equal(R.inWindow(at("2026-12-18T02:30:00Z")), false);     // 9:30 PM NY (Asia): apagado
  assert.equal(R.inWindow(at("2026-12-17T08:00:00Z")), false);     // 3:00 AM NY (Londres): apagado
  assert.equal(R.inWindow(at("2026-12-17T15:00:00Z")), true);      // NY
});

// ---------- v4.55: solo cerca del nivel, stop, meta y resultado ----------
const plano = (px, n = 40) => Array.from({ length: n }, (_, i) => [NOW - (n - i) * Q, px, px * 1.001, px * 0.999, px, 100]);

test("v4.55: precio 17 % bajo el mínimo mensual no cuenta como toque ni está cerca", () => {
  const K = plano(45573), lv = { id: "M-", side: "L", px: 55126.7 };
  assert.equal(R.touchInfo(K, lv, 300).touched, false);
  assert.equal(R.touchInfo(plano(55200), lv, 300).touched, true);
  const S = serie(); S.month = { ym: "2026-11", h: 130, l: 125 };   // precio ~106: el mínimo mensual quedó roto muy arriba
  const it = R.analyze(S, NOW).items.find((i) => i.lv.id === "M-");
  assert.equal(it.touched, false); assert.equal(it.active, false); assert.equal(it.close, false);
});

test("v4.55: límite de 0,7 % a cada lado del nivel", () => {
  const near = (px) => { const K = serie(); K.month = { ym: "2026-11", h: 200, l: px }; return R.analyze(K, NOW).items.find((i) => i.lv.id === "M-").close; };
  const p = serie().at(-1)[4];
  assert.equal(near(p / 1.0069), true); assert.equal(near(p / 1.0071), false);
  assert.equal(near(p / 0.9931), true); assert.equal(near(p / 0.9929), false);
});

test("v4.55: stop detrás de la última hora, piso de 0,3 % y meta 1 a 1", () => {
  const hour = [[0, 100, 101, 99, 100], [0, 100, 101, 98, 100], [0, 100, 102, 99, 100], [0, 100, 101, 99, 100]];
  assert.deepEqual(R.planOf({ lv: { side: "L" } }, { p: 100, hour }), { side: "L", entry: 100, stop: 98, meta: 102 });
  assert.deepEqual(R.planOf({ lv: { side: "H" } }, { p: 100, hour }), { side: "H", entry: 100, stop: 102, meta: 98 });
  const f = R.planOf({ lv: { side: "H" } }, { p: 50000, hour: [[0, 50000, 50010, 49990, 50000]] });   // 10 puntos: muy apretado
  assert.ok(Math.abs(f.stop - 50150) < 1e-6 && Math.abs(f.meta - 49850) < 1e-6);
  const r = R.analyze(serie(), NOW), it = r.items.find((i) => i.lv.id === "D-");
  assert.match(R.alertText("BTC", it, r.p, NOW, R.planOf(it, r)), /Stop [\d.,]+ · 🎯 Meta [\d.,]+/);
});

test("v4.55: resultado con velas de 5 min (meta, stop, los dos a la vez, cierre y sin datos)", () => {
  const from = NOW, end = R.sesEnd(from), b = (i, h, l, c = 100) => [from + i * 300000, 100, h, l, c];
  assert.equal(end, Date.UTC(2026, 11, 15, 21, 0));   // 4:00 PM ET
  const tr = { m: "BTC", side: "L", entry: 100, stop: 99, meta: 101, from, end }, late = end + 120000;
  assert.equal(R.settle(tr, [b(0, 100.5, 99.5), b(1, 101, 99.6)], late).status, "meta");
  assert.equal(R.settle(tr, [b(0, 100.5, 99)], late).status, "stop");
  assert.equal(R.settle(tr, [b(0, 102, 98)], late).status, "stop");
  assert.equal(R.settle({ ...tr, side: "H", stop: 101, meta: 99 }, [b(0, 100.5, 98.9)], late).status, "meta");
  assert.equal(R.settle(tr, [b(-1, 105, 90), b(0, 100.5, 99.5)], from + 600000), null);   // la vela anterior no cuenta
  assert.equal(R.settle(tr, [b(0, 105, 99.5)], from + 60000), null);                      // vela sin cerrar
  const n = (end - from) / 300000, day = Array.from({ length: n }, (_, i) => b(i, 100.6, 99.5, 100.5));
  const c = R.settle(tr, day, late); assert.equal(c.status, "cierre"); assert.ok(Math.abs(c.r - 0.5) < 1e-9);
  assert.equal(R.settle(tr, day.slice(0, 5), late), null);                                // faltan velas: espera
  assert.equal(R.settle(tr, [], end + 13 * 3600000).status, "sin datos");
});

test("v4.55: seguimiento publica una vez, reintenta si Discord falla y el récord no duplica semanal + mensual", async () => {
  const { kvSet, kvGet } = await import("../src/store.js");
  const from = NOW, t = { m: "BTC", side: "L", entry: 100, stop: 99, meta: 101, t: from + 30000, from, end: R.sesEnd(from), px: 100 };
  kvSet("radarTrades", [{ ...t, lv: "W-" }, { ...t, lv: "M-" }, { ...t, m: "YM", lv: "W-" }]);
  const out = [], bars = async (m) => [[from, 100, m === "YM" ? 100.5 : 101.2, m === "YM" ? 98.9 : 99.5, 100]], now = from + 330000;
  await R.radarFollow(now, bars, async () => { throw new Error("Discord caído"); });
  assert.ok(kvGet("radarTrades").every((x) => x.status && !x.said));
  await R.radarFollow(now + 60000, bars, async (x) => out.push(x)); await R.radarFollow(now + 120000, bars, async (x) => out.push(x));
  assert.equal(out.length, 3); assert.match(out[0], /✅ .*Bitcoin · COMPRA.*llegó a la meta · \+1\.00R/); assert.match(out[2], /❌ .*Dow/);
  const rec = await R.radarCommand("radar resultados");
  assert.match(rec, /\*\*Total\*\* · ✅ 1 · ❌ 1/); assert.match(rec, /Bitcoin\*\* · ✅ 1/);
  assert.match(await R.radarCommand("radar resúmenes apagar", true), /apagados/);
  kvSet("radarTrades", []);
});

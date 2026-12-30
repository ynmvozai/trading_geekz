// v4.47 · RADAR NY: dice si el precio está en un alto/mínimo DIARIO (día anterior) o SEMANAL (semana pasada)
// antes y durante la sesión de Nueva York, y avisa cuando en ese nivel aparece: barrido de liquidez, order block (OB),
// OB con FVG, u OB con la vela siguiente de mucho volumen. Solo informa: nunca opera. Velas de 15 min.
// Sesiones: Asia, Londres y Nueva York. Mercados: Nasdaq, Dow (Yahoo/CNBC), Oro, Bitcoin, Solana (Binance). Canal #sesion-ny (New York Session). Comando en #agent: "radar".
import { ENV, SYMS } from "./config.js";
import { klinesRaw } from "./binance.js";
import { idxBars } from "./chart.js";
import { sesPost, SES } from "./sesionny.js";
import { structure, orderBlock, fvgs } from "./lectura.js";
import { feed } from "./market.js";
import { walletFlow, hlStatus } from "./hyper.js";
import { kvGet, kvSet } from "./store.js";
import { etParts, log } from "./util.js";
import { FEE_RT, MIN_STOP } from "./risk.js";

// Sesiones (se definen en hora de Nueva York para que sigan el horario de verano; los mensajes salen en hora de Puerto Rico):
// Asia 8:00–11:00 PM ET (dom–jue) · Londres 2:00–5:00 AM ET (lun–vie) · Nueva York 7:00 AM (previa) – 12:30 PM ET (lun–vie).
export const RP = { band: 0.15, touchLook: 8, obFresh: 6, volRel: 1.5, volN: 20, tf: 900000, bigUsd: 5e6, bigMin: 60,
  maxDist: 0.007,   // v4.55: solo avisa con el precio a 0,7 % o menos del nivel
  stopBars: 4, rr: 1, endEt: 16 * 60 };   // v4.55: stop detrás de la última hora (4 velas de 15 min), meta 1 a 1, se cierra a las 4:00 PM ET
export const SESS = [
  // v4.54 (Yasser, 17 dic): Asia y Londres apagadas; el Radar solo habla en Nueva York.
  { id: "ny", name: "Nueva York", days: ["Mon", "Tue", "Wed", "Thu", "Fri"], from: 7 * 60, to: 12 * 60 + 30 },
];
export const RMKTS = ["NQ", "YM", "XAU", "BTC", "SOL"];
const MN = { NQ: "Nasdaq", YM: "Dow", XAU: "Oro", BTC: "Bitcoin", SOL: "Solana" };
// v4.54 (17 dic): solo avisan los niveles SEMANALES y MENSUALES (Yasser). El diario se sigue calculando (banda), pero no se publica.
export const LV_ON = ["W", "M"];
export const onLv = (it) => LV_ON.includes(it.lv.id[0]);
const LVN = { "D+": "alto de ayer", "D-": "mínimo de ayer", "W+": "alto semanal", "W-": "mínimo semanal", "M+": "alto mensual", "M-": "mínimo mensual" };
const UA = { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36", accept: "application/json" };

// ---------- fechas de Nueva York ----------
const NYF = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
export const nyDate = (t) => NYF.format(new Date(t));
const dow = (d) => new Date(d + "T12:00:00Z").getUTCDay();
const monday = (d) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };
export function sessionOf(now = Date.now()) {
  const e = etParts(now), m = e.hour * 60 + e.minute;
  return SESS.find((x) => x.days.includes(e.weekday) && m >= x.from && m < x.to) || null;
}
export const inWindow = (now = Date.now()) => !!sessionOf(now);
export const horaPR = (t) => new Date(t).toLocaleTimeString("en-US", { timeZone: "America/Puerto_Rico", hour: "numeric", minute: "2-digit" });

// ---------- niveles ----------
// K: velas de 15 min [t,o,h,l,c,v] (cerradas). Día anterior = último día hábil antes de hoy; semana pasada = semana lunes–domingo anterior.
export function levelsOf(K, now = Date.now()) {
  const today = nyDate(now + 4 * 3600000), thisWk = monday(today), days = new Map(), wks = new Map();
  for (const k of K) {
    const d = nyDate(k[0]), w = monday(d);
    const a = days.get(d) || (days.set(d, { h: -Infinity, l: Infinity }), days.get(d)); a.h = Math.max(a.h, k[2]); a.l = Math.min(a.l, k[3]);
    const b = wks.get(w) || (wks.set(w, { h: -Infinity, l: Infinity, n: 0 }), wks.get(w)); b.h = Math.max(b.h, k[2]); b.l = Math.min(b.l, k[3]); b.n++;
  }
  const dKeys = [...days.keys()].filter((d) => d < today && ![0, 6].includes(dow(d))).sort();
  const wKeys = [...wks.keys()].filter((w) => w < thisWk).sort();
  const out = [], pd = dKeys.at(-1), pw = wKeys.at(-1);
  if (pd) { out.push({ id: "D+", side: "H", px: days.get(pd).h, from: pd }, { id: "D-", side: "L", px: days.get(pd).l, from: pd }); }
  // semana pasada solo si hay una semana completa de datos (≥ 300 velas de 15 min ≈ 3+ días)
  if (pw && wks.get(pw).n >= 300) out.push({ id: "W+", side: "H", px: wks.get(pw).h, from: pw }, { id: "W-", side: "L", px: wks.get(pw).l, from: pw });
  // mes pasado: viene aparte (velas diarias), porque 15 min no cubre un mes entero
  if (K.month && isFinite(K.month.h) && isFinite(K.month.l)) out.push({ id: "M+", side: "H", px: K.month.h, from: K.month.ym }, { id: "M-", side: "L", px: K.month.l, from: K.month.ym });
  const ranges = dKeys.slice(-10).map((d) => days.get(d).h - days.get(d).l).filter((x) => x > 0);
  const avg = ranges.length ? ranges.reduce((s, x) => s + x, 0) / ranges.length : 0;
  return { levels: out, band: avg * RP.band, avgRange: avg, today };
}

// ---------- detección ----------
const swept = (k, lv) => (lv.side === "H" ? k[2] > lv.px && k[4] < lv.px : k[3] < lv.px && k[4] > lv.px);
// ¿Tocó la zona del nivel (o la pasó) en las últimas `look` velas?
export function touchInfo(K, lv, band, look = RP.touchLook) {
  const w = K.slice(-look); let first = -1;
  // v4.55: la vela tiene que pasar POR la zona (antes bastaba con estar del otro lado, aunque fuera a 17 %).
  w.forEach((k, i) => { if (first < 0 && k[2] >= lv.px - band && k[3] <= lv.px + band) first = i; });
  return { touched: first >= 0, first: first < 0 ? null : K.length - look + first };
}
// Barrido reciente: alguna de las últimas `look` velas pasó el nivel con la mecha y cerró del lado de dentro.
export function sweepInfo(K, lv, look = RP.touchLook) {
  for (let i = K.length - 1; i >= Math.max(0, K.length - look); i--) if (swept(K[i], lv)) return { i, t: K[i][0], wick: lv.side === "H" ? K[i][2] : K[i][3], close: K[i][4] };
  return null;
}
// OB a favor del nivel (mínimo → OB alcista; alto → OB bajista), formado hace poco, con su extremo en la zona del nivel.
export function obSetup(K, lv, band) {
  const st = structure(K), ev = st.ev; if (!ev) return null;
  const want = lv.side === "L" ? 1 : -1;
  if (ev.dir !== want || K.length - 1 - ev.i > RP.obFresh) return null;
  const ob = orderBlock(K, ev); if (!ob || ob.side !== want) return null;
  if (want > 0 ? ob.bot > lv.px + band : ob.top < lv.px - band) return null;
  const obI = K.findIndex((k) => k[0] === ob.t); if (obI < 0) return null;
  // FVG sin llenar del mismo lado dentro del impulso
  const fvg = fvgs(K).find((z) => { const j = K.findIndex((k) => k[0] === z.t); return z.side === want && j > obI && j <= ev.i + 2; }) || null;
  // vela siguiente al OB con volumen relativo alto y a favor
  let vol = null; const nx = K[obI + 1];
  if (nx && nx[5] != null && obI >= RP.volN) {
    const prev = K.slice(obI + 1 - RP.volN, obI + 1).map((k) => k[5]).filter((v) => v != null && v > 0);
    const avg = prev.length ? prev.reduce((s, x) => s + x, 0) / prev.length : 0, rel = avg ? nx[5] / avg : 0;
    if (rel >= RP.volRel && (want > 0 ? nx[4] > nx[1] : nx[4] < nx[1])) vol = { rel };
  }
  return { ob, fvg, vol, ev, obI };
}
// Análisis de un mercado: niveles tocados + componentes activos en cada uno.
export function analyze(K, now = Date.now()) {
  const { levels, band, avgRange } = levelsOf(K, now), p = K.at(-1)[4];
  const items = levels.map((lv) => {
    const t = touchInfo(K, lv, band), sw = sweepInfo(K, lv), ob = t.touched || sw ? obSetup(K, lv, band) : null;
    const near = Math.abs(p - lv.px) <= band, ago = t.first == null ? null : (K.length - t.first) * 15;   // near: el precio está en el nivel ahora; ago: minutos desde el primer toque reciente
    return { lv, dist: (lv.px - p) / p, close: Math.abs(p - lv.px) <= lv.px * RP.maxDist, ...t, near, ago, sweep: sw, setup: ob, active: !!(sw || ob) && (t.touched || !!sw) };
  });
  return { p, band, avgRange, items, last: K.at(-1)[0], hour: K.slice(-RP.stopBars) };
}
// v4.55: plan de la señal. Stop detrás del extremo de la última hora (mínimo 0,3 % del precio, MIN_STOP), meta a la misma distancia.
export function planOf(it, r) {
  const g = it.lv.side === "L" ? 1 : -1, p = r.p;
  const ext = g > 0 ? Math.min(...r.hour.map((k) => k[3])) : Math.max(...r.hour.map((k) => k[2]));
  const risk = Math.max((p - ext) * g, p * MIN_STOP);
  return { side: it.lv.side, entry: p, stop: p - g * risk, meta: p + g * risk * RP.rr };
}

// ---------- texto (v4.53: formato corto, sin rangos ni notas) ----------
const fmt = (m, v) => Number(v).toLocaleString("en-US", { maximumFractionDigits: SYMS[m] ? SYMS[m].dec : 2, minimumFractionDigits: 0 });
const pct = (x) => Math.abs(x * 100).toFixed(2) + "%";
const sesName = (now) => { const sn = sessionOf(now); return sn ? " · " + sn.name : ""; };
const lado = (it) => (it.lv.side === "L" ? "COMPRA" : "VENTA");
const dot = (it) => (it.lv.side === "L" ? "🟢" : "🔴");
export const tags = (it) => [it.sweep && "Barrido", it.setup && "OB", it.setup && it.setup.fvg && "FVG", it.setup && it.setup.vol && "Volumen"].filter(Boolean).join(" + ");
const pie = (m, p, now) => "Precio " + fmt(m, p) + " · " + horaPR(now) + sesName(now);
const planLine = (m, pl) => "🛑 Stop " + fmt(m, pl.stop) + " · 🎯 Meta " + fmt(m, pl.meta) + "\n";
export function alertText(m, it, p, now = Date.now(), pl = null) {
  return dot(it) + " **" + MN[m] + " · " + lado(it) + "** en el **" + LVN[it.lv.id] + "** (" + fmt(m, it.lv.px) + ")\n" + tags(it) + "\n" + (pl ? planLine(m, pl) : "") + pie(m, p, now);
}
export function arriveText(m, it, p, now = Date.now()) {
  return "📍 **" + MN[m] + "** tocó el **" + LVN[it.lv.id] + "** (" + fmt(m, it.lv.px) + ")\n" + pie(m, p, now);
}
// Una línea por mercado: en qué zona está, o cuál es la más cercana y a qué %.
export function statusText(res, title) {
  const L = [title];
  for (const m of RMKTS) {
    const r = res[m];
    if (!r || r.err) { L.push("⚪ **" + MN[m] + "** · sin dato"); continue; }
    const its = r.items.filter(onLv);
    const at = its.filter((i) => i.near), act = its.find((i) => i.active && i.close);
    const near = its.slice().sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist))[0];
    let t = at.length ? "📍 **" + MN[m] + " " + fmt(m, r.p) + "** · en el " + at.map((i) => LVN[i.lv.id]).join(" y ")
      : "⚪ **" + MN[m] + " " + fmt(m, r.p) + "** · lejos de zonas" + (near ? " (" + LVN[near.lv.id] + " a " + pct(near.dist) + ")" : "");
    if (act) t += " · " + dot(act) + " " + lado(act) + ": " + tags(act);
    L.push(t);
  }
  L.push("-# Wallets: " + hlStatus());
  return L.join("\n");
}

// Zonas con lo cerca que está cada una en % (la más cercana primero). Solo a pedido: "radar zonas" en #agent.
export const ZMKTS = ["YM", "XAU", "NQ"];
export function zonesText(res, title) {
  const L = [title];
  for (const m of ZMKTS) {
    const r = res[m];
    if (!r || r.err) { L.push("⚪ **" + MN[m] + "** · sin dato"); continue; }
    L.push("**" + MN[m] + " " + fmt(m, r.p) + "**");
    for (const i of r.items.filter(onLv).sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist)))
      L.push((i.near ? "📍 " : i.lv.px > r.p ? "🔺 " : "🔻 ") + LVN[i.lv.id] + " " + fmt(m, i.lv.px) + " · " + (i.near ? "en la zona" : "a " + pct(i.dist)));
  }
  return L.join("\n");
}

// ---------- datos ----------
async function yahooBars(m, tf = "15m", range = "1mo") {
  const sym = m === "NQ" ? "NQ=F" : "YM=F";
  const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(sym) + "?interval=" + tf + "&range=" + range, { headers: UA, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
  const j = await r.json(), x = j && j.chart && j.chart.result && j.chart.result[0];
  if (!x || !Array.isArray(x.timestamp)) throw new Error("Yahoo sin velas");
  const q = x.indicators.quote[0];
  return x.timestamp.map((t, i) => [t * 1000, q.open[i], q.high[i], q.low[i], q.close[i], q.volume && q.volume[i] != null ? q.volume[i] : null]).filter((b) => b.slice(1, 5).every((v) => v != null && isFinite(v)));
}
// Alto y mínimo del mes calendario pasado, con velas diarias. Se guarda por mercado y por mes.
export function monthOf(D, now = Date.now()) {   // D: [[fecha "YYYY-MM-DD", alto, mínimo]]
  const d = new Date(nyDate(now) + "T12:00:00Z"); d.setUTCDate(0); const ym = d.toISOString().slice(0, 7);
  const x = D.filter((r) => r[0].slice(0, 7) === ym && isFinite(r[1]) && isFinite(r[2]));
  return x.length >= 10 ? { ym, h: Math.max(...x.map((r) => r[1])), l: Math.min(...x.map((r) => r[2])) } : null;
}
const mCache = {};
async function monthHL(m, now) {
  const key = nyDate(now).slice(0, 7); if (mCache[m] && mCache[m].key === key) return mCache[m].v;
  let D;
  if (m === "NQ" || m === "YM") {
    const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(m === "NQ" ? "NQ=F" : "YM=F") + "?interval=1d&range=3mo", { headers: UA, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error("Yahoo HTTP " + r.status);
    const j = await r.json(), x = j.chart.result[0], q = x.indicators.quote[0];
    D = x.timestamp.map((t, i) => [nyDate(t * 1000), q.high[i], q.low[i]]).filter((r) => r[1] != null && r[2] != null);
  } else D = (await klinesRaw(SYMS[m].label, "1d", 70)).map((k) => [new Date(k[0]).toISOString().slice(0, 10), +k[2], +k[3]]);
  const v = monthOf(D, now); if (v) mCache[m] = { key, v };
  return v;
}
export async function k15(m, now = Date.now()) {
  let K;
  if (m === "NQ" || m === "YM") {
    try { K = await yahooBars(m); }
    catch (e) { log("Radar", m, "Yahoo:", e.message); K = (await idxBars(m, "15m")).map((b) => [b[0], b[1], b[2], b[3], b[4], null]); }
  } else K = (await klinesRaw(SYMS[m].label, "15m", 1500)).map((k) => [k[0], +k[1], +k[2], +k[3], +k[4], +k[5]]);
  K = K.filter((k) => k[0] + RP.tf <= now);
  if (K.length < 60) throw new Error("pocas velas");
  try { K.month = await monthHL(m, now); } catch (e) { log("Radar", m, "mensual:", e.message); }
  return K;
}
export async function radarAll(now = Date.now(), only = null) {
  const out = {};
  await Promise.all((only || RMKTS).map(async (m) => { try { out[m] = analyze(await k15(m, now), now); } catch (e) { out[m] = { err: e.message }; } }));
  return out;
}

// ---------- órdenes grandes (solo cripto: Bitcoin y Solana) ----------
// Orden de $5M o más a favor del setup (compra en un mínimo, venta en un alto), dentro de la zona del nivel, en la última hora.
export function bigOrders(m, it, band, now = Date.now(), list = feed) {
  if (!SYMS[m] || SYMS[m].ch !== "crypto") return null;
  const want = it.lv.side === "L" ? "buy" : "sell", zone = Math.max(band * 3, Math.abs(it.lv.px) * 0.0015);
  return list.filter((o) => o.sym === m && o.side === want && o.usd >= RP.bigUsd && o.t >= now - RP.bigMin * 60000 && Math.abs(o.price - it.lv.px) <= zone).sort((a, b) => b.usd - a.usd)[0] || null;
}
const usdM = (u) => "$" + (u / 1e6).toFixed(1) + "M";
const aHead = (m, it) => "⭐ **A++ " + MN[m] + " · " + lado(it) + "** en el **" + LVN[it.lv.id] + "** (" + fmt(m, it.lv.px) + ")\n";
export const aplusText = (m, it, o) => aHead(m, it) + "Orden de " + (o.side === "buy" ? "compra" : "venta") + " de " + usdM(o.usd) + " ahí";

// La misma wallet con $3M o más NETOS a favor del setup dentro de la zona, en la última hora (Hyperliquid: ahí cada operación trae la wallet).
const zoneOf = (it, band) => Math.max(band * 3, Math.abs(it.lv.px) * 0.0015);
export function walletBig(m, it, band, now = Date.now(), store) {
  if (!SYMS[m] || SYMS[m].ch !== "crypto") return null;
  return walletFlow(m, it.lv.side === "L" ? "buy" : "sell", it.lv.px, zoneOf(it, band), now, store);
}
const shortW = (w) => w.length > 12 ? w.slice(0, 6) + "…" + w.slice(-4) : w;
export const walletText = (m, it, w) => aHead(m, it) + "Una wallet " + (w.side === "buy" ? "compró " : "vendió ") + usdM(w.usd) + " ahí (" + shortW(w.wallet) + ")";

// ---------- resultado de cada señal (v4.55) ----------
// Se sigue con velas de 5 min desde la entrada hasta las 4:00 PM ET. Si una vela toca stop y meta, cuenta stop.
export const sesEnd = (t) => { const e = etParts(t); return t - (t % 60000) + (RP.endEt - (e.hour * 60 + e.minute)) * 60000; };
export function settle(tr, bars, now = Date.now()) {
  const g = tr.side === "L" ? 1 : -1, risk = Math.abs(tr.entry - tr.stop);
  const B = bars.filter((b) => b[0] >= tr.from && b[0] < tr.end && b[0] + 300000 <= now);
  for (const b of B) {
    if (g > 0 ? b[3] <= tr.stop : b[2] >= tr.stop) return { status: "stop", r: -1, exit: tr.stop, endT: b[0] + 300000 };
    if (g > 0 ? b[2] >= tr.meta : b[3] <= tr.meta) return { status: "meta", r: RP.rr, exit: tr.meta, endT: b[0] + 300000 };
  }
  if (now < tr.end + 60000) return null;
  const last = B.at(-1);
  if (last && last[0] + 300000 >= tr.end - 900000) return { status: "cierre", r: ((last[4] - tr.entry) * g) / risk, exit: last[4], endT: tr.end };
  return now > tr.end + 12 * 3600000 ? { status: "sin datos", r: null, exit: null, endT: tr.end } : null;   // no se inventa: 12 h de reintentos
}
const rTxt = (r) => (r >= 0 ? "+" : "") + r.toFixed(2) + "R";
// La comisión (0,1 % ida y vuelta) solo aplica a los de Binance; en los índices depende del bróker.
export const netoR = (tr) => tr.r - (SYMS[tr.m] ? (FEE_RT * tr.entry) / Math.abs(tr.entry - tr.stop) : 0);
export function resultText(tr) {
  const head = "**" + MN[tr.m] + " · " + (tr.side === "L" ? "COMPRA" : "VENTA") + "** en el " + LVN[tr.lv];
  if (tr.status === "sin datos") return "⚪ " + head + ": sin velas para medir el resultado";
  const t = { meta: "✅ " + head + ": llegó a la meta", stop: "❌ " + head + ": tocó el stop", cierre: "⏳ " + head + ": cerró la sesión sin tocar stop ni meta" }[tr.status];
  return t + " · " + rTxt(tr.r) + "\nEntrada " + fmt(tr.m, tr.entry) + " → salida " + fmt(tr.m, tr.exit) + " · " + horaPR(tr.t) + " → " + horaPR(tr.endT);
}
export function recordText(list = kvGet("radarTrades", []) || []) {
  const seen = new Set(), done = list.filter((x) => { const k = x.m + x.side + x.from; if (x.r == null || seen.has(k)) return false; seen.add(k); return true; });   // semanal y mensual a la vez = una sola señal
  const L = ["📊 **Altos y bajos · resultados**"], open = list.filter((x) => !x.status).length;
  if (!done.length) return L[0] + "\nTodavía no hay señales cerradas." + (open ? " En seguimiento: " + open + "." : "");
  const line = (n, a) => "**" + n + "** · ✅ " + a.filter((x) => x.status === "meta").length + " · ❌ " + a.filter((x) => x.status === "stop").length + " · ⏳ " + a.filter((x) => x.status === "cierre").length + " · total " + rTxt(a.reduce((s, x) => s + x.r, 0)) + " · con comisión " + rTxt(a.reduce((s, x) => s + netoR(x), 0));
  L.push(line("Total", done));
  for (const m of RMKTS) { const a = done.filter((x) => x.m === m); if (a.length) L.push(line(MN[m], a)); }
  if (open) L.push("En seguimiento: " + open);
  L.push("-# Meta 1 a 1, velas de 5 min. Dow y Nasdaq sin comisión. Hacen falta 50 o más para confiar.");
  return L.join("\n");
}
async function k5(m, from) {
  if (m !== "NQ" && m !== "YM") return (await klinesRaw(SYMS[m].label, "5m", 200, from)).map((k) => [k[0], +k[1], +k[2], +k[3], +k[4]]);
  try { return await yahooBars(m, "5m", "5d"); } catch (e) { log("Radar", m, "Yahoo 5m:", e.message); return idxBars(m, "5m"); }
}
function openTrade(m, it, r, now, pl) {
  const a = kvGet("radarTrades", []) || [], from = r.last + RP.tf;
  a.push({ m, lv: it.lv.id, px: it.lv.px, ...pl, t: now, from, end: sesEnd(from) }); kvSet("radarTrades", a.slice(-400));
}
let following = false; const seen5 = {};
export async function radarFollow(now = Date.now(), bars = k5, say = post) {
  if (following) return; following = true;
  try {
    const a = kvGet("radarTrades", []) || [], slot = Math.floor(now / 300000);
    for (const tr of a) {
      if (tr.said) continue;
      if (!tr.status) {
        const k = tr.m + tr.lv + tr.from; if (seen5[k] === slot || now - slot * 300000 < 20000) continue;   // una revisión por vela de 5 min
        let res; try { res = settle(tr, await bars(tr.m, tr.from), now); seen5[k] = slot; } catch (e) { log("Radar resultado", tr.m, e.message); if (now > tr.end + 12 * 3600000) res = settle(tr, [], now); }
        if (!res) continue;
        delete seen5[k]; Object.assign(tr, res); save(tr);
      }
      try { await say(resultText(tr)); tr.said = 1; save(tr); } catch (e) { log("Radar resultado:", e.message); }
    }
  } finally { following = false; }
}
// Se relee la lista al guardar: entre medio pudo entrar una señal nueva.
function save(tr) { const a = kvGet("radarTrades", []) || [], i = a.findIndex((x) => x.m === tr.m && x.lv === tr.lv && x.from === tr.from); if (i >= 0) { a[i] = tr; kvSet("radarTrades", a); } }

// ---------- publicación ----------
export const RN = { err: "", sent: 0 };
// Va al canal que ya existe: #sesion-ny (New York Session). sesPost usa el webhook o el bot, como el resto de ese canal.
const post = async (txt) => { const f = SES.failed; await sesPost(txt); if (SES.failed > f) throw new Error(SES.lastErr || "no pude escribir en #sesion-ny"); RN.sent++; };
const state = (now) => { const d = nyDate(now); let s = kvGet("radarNy", null); if (!s || s.date !== d) s = { date: d, done: {}, last: {} }; return s; };
function logSetup(m, it, p, t, extra = {}) { const a = kvGet("radarLog", []) || []; a.push({ t, m, lv: it.lv.id, px: it.lv.px, p, ses: (sessionOf(t) || {}).id, sweep: !!it.sweep, ob: !!it.setup, fvg: !!(it.setup && it.setup.fvg), vol: !!(it.setup && it.setup.vol), ...extra }); kvSet("radarLog", a.slice(-400)); }
const lastRes = {};   // último análisis por mercado (para revisar las órdenes grandes cada minuto en cripto)

// Cada minuto, dentro de Asia, Londres o Nueva York. El canal solo habla cuando el precio llega a un nivel (nada de tableros programados).
export async function radarTick(now = Date.now()) {
  if (!(ENV.hooks.sesion || (ENV.botToken && ENV.sesionChannelId))) return;
  await radarFollow(now);   // las señales abiertas se siguen hasta el cierre, aunque el radar esté fuera de ventana o apagado
  if (kvGet("radarOff", false) || !inWindow(now)) return;
  const s = state(now), boundary = Math.floor(now / RP.tf) * RP.tf, sid = (sessionOf(now) || {}).id;
  try {
    for (const m of RMKTS) {
      if (s.last[m] >= boundary || now - boundary < 20000) continue;   // una revisión por vela, con 20 s de margen
      let r; try { r = analyze(await k15(m, now), now); } catch (err) { log("Radar", m, err.message); continue; }
      if (r.last + RP.tf < boundary) continue;   // la vela nueva aún no aparece: se reintenta
      s.last[m] = boundary; lastRes[m] = r;
      for (const it of r.items.filter(onLv)) {
        if (!it.close) continue;   // v4.55: lejos del nivel no se avisa (si el precio vuelve, avisa entonces)
        const k = m + "|" + it.lv.id + "|" + sid;   // una vez por zona y por sesión: un aviso de llegada y, si aparece, un aviso de setup
        if ((it.sweep || it.setup) && !s.done[k + "|set"]) { s.done[k + "|set"] = 1; s.done[k + "|arr"] = 1; kvSet("radarNy", s); logSetup(m, it, r.p, now); const pl = planOf(it, r); openTrade(m, it, r, now, pl); await post(alertText(m, it, r.p, now, pl)); }
        else if (it.touched && !s.done[k + "|arr"]) { s.done[k + "|arr"] = 1; kvSet("radarNy", s); await post(arriveText(m, it, r.p, now)); }
      }
    }
    // Cripto: orden de $5M+ a favor, cada minuto sobre el último análisis (sin esperar a la vela siguiente).
    for (const m of ["BTC", "SOL"]) {
      const r = lastRes[m]; if (!r || r.err) continue;
      for (const it of r.items.filter(onLv)) {
        if (!it.active || !it.close) continue;
        const o = bigOrders(m, it, r.band, now); if (!o) continue;
        const k = m + "|" + it.lv.id + "|app|" + o.t; if (s.done[k]) continue;
        s.done[k] = 1; kvSet("radarNy", s); logSetup(m, it, r.p, now, { aplus: true, big: o.usd }); await post(aplusText(m, it, o));
      }
      for (const it of r.items.filter(onLv)) {   // misma wallet ≥ $3M netos en la zona (una vez por wallet, nivel y día)
        if (!it.active || !it.close) continue;
        const w = walletBig(m, it, r.band, now); if (!w) continue;
        const k = m + "|" + it.lv.id + "|wal|" + w.wallet; if (s.done[k]) continue;
        s.done[k] = 1; kvSet("radarNy", s); logSetup(m, it, r.p, now, { aplus: true, wallet: w.wallet, walletUsd: Math.round(w.usd) }); await post(walletText(m, it, w));
      }
    }
    kvSet("radarNy", s); RN.err = "";
  } catch (err) { RN.err = err.message; log("Radar NY:", err.message); }
}

// Comando en #agent: "radar", "radar oro", "radar nasdaq", "radar apagar/encender" (dueño), "radar resumenes encender/apagar" (dueño).
export function radarCommand(ql, admin = false) {
  const m = /^radar(?:\s+ny)?(?:\s+(zonas|resultados|oro|xau|gold|btc|bitcoin|sol|solana|nasdaq|nq|dow|us30|ym|apagar|encender|res[uú]menes?\s+(?:apagar|encender)))?$/.exec(ql);
  if (!m) return null;
  const w = m[1];
  if (w === "resultados") return Promise.resolve(recordText());
  if (w && /^(apagar|encender|res)/.test(w)) {
    if (!admin) return Promise.resolve("Solo el dueño del servidor puede cambiar el radar.");
    const on = /encender/.test(w);
    if (/^res/.test(w)) { kvSet("sesQuiet", !on); return Promise.resolve("Resúmenes programados de #sesion-ny " + (on ? "encendidos (9:00 AM, apertura, cada hora y cierre)." : "apagados: el canal solo habla cuando el precio llega a una zona.")); }
    kvSet("radarOff", !on); return Promise.resolve("Radar NY " + (on ? "encendido" : "apagado") + ".");
  }
  if (w === "zonas") return radarAll(Date.now(), ZMKTS).then((r) => zonesText(r, "🗺️ **Zonas** · " + horaPR(Date.now()))).catch((e) => "No pude armar las zonas: " + e.message);
  const only = w ? [/oro|xau|gold/.test(w) ? "XAU" : /btc|bitcoin/.test(w) ? "BTC" : /sol/.test(w) ? "SOL" : /nasdaq|nq/.test(w) ? "NQ" : "YM"] : null;
  const sn = sessionOf();
  return radarAll(Date.now(), only).then((r) => statusText(r, "🧭 **Radar** · " + horaPR(Date.now()) + (sn ? " · " + sn.name : " · fuera de sesión"))).catch((e) => "No pude armar el radar: " + e.message);
}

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
import { walletFlow, hlStatus, HP } from "./hyper.js";
import { kvGet, kvSet } from "./store.js";
import { etParts, log } from "./util.js";

// Sesiones (se definen en hora de Nueva York para que sigan el horario de verano; los mensajes salen en hora de Puerto Rico):
// Asia 8:00–11:00 PM ET (dom–jue) · Londres 2:00–5:00 AM ET (lun–vie) · Nueva York 7:00 AM (previa) – 12:30 PM ET (lun–vie).
export const RP = { band: 0.15, touchLook: 8, obFresh: 6, volRel: 1.5, volN: 20, tf: 900000, bigUsd: 5e6, bigMin: 60 };
export const SESS = [
  { id: "asia", name: "Asia", days: ["Sun", "Mon", "Tue", "Wed", "Thu"], from: 20 * 60, to: 23 * 60 },
  { id: "london", name: "Londres", days: ["Mon", "Tue", "Wed", "Thu", "Fri"], from: 2 * 60, to: 5 * 60 },
  { id: "ny", name: "Nueva York", days: ["Mon", "Tue", "Wed", "Thu", "Fri"], from: 7 * 60, to: 12 * 60 + 30 },
];
export const RMKTS = ["NQ", "YM", "XAU", "BTC", "SOL"];
const MN = { NQ: "Nasdaq", YM: "Dow", XAU: "Oro", BTC: "Bitcoin", SOL: "Solana" };
const LVN = { "D+": "alto diario (ayer)", "D-": "mínimo diario (ayer)", "W+": "alto semanal (semana pasada)", "W-": "mínimo semanal (semana pasada)", "M+": "alto mensual (mes pasado)", "M-": "mínimo mensual (mes pasado)" };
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
  w.forEach((k, i) => { if (first < 0 && (lv.side === "H" ? k[2] >= lv.px - band : k[3] <= lv.px + band)) first = i; });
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
    return { lv, dist: (lv.px - p) / p, ...t, near, ago, sweep: sw, setup: ob, active: !!(sw || ob) && (t.touched || !!sw) };
  });
  return { p, band, avgRange, items, last: K.at(-1)[0] };
}

// ---------- texto ----------
const fmt = (m, v) => Number(v).toLocaleString("en-US", { maximumFractionDigits: SYMS[m] ? SYMS[m].dec : 2, minimumFractionDigits: 0 });
const pc = (x) => (x >= 0 ? "+" : "−") + Math.abs(x * 100).toFixed(2) + "%";
const comps = (m, it) => {
  const L = [], s = it.sweep, o = it.setup, buy = it.lv.side === "L";
  if (s) L.push("🧹 Barrido de liquidez: mecha " + fmt(m, s.wick) + ", cerró de vuelta en " + fmt(m, s.close));
  if (o) {
    L.push("🧱 OB " + (buy ? "alcista " : "bajista ") + fmt(m, o.ob.bot) + "–" + fmt(m, o.ob.top) + (o.ev ? " (" + o.ev.type + ")" : ""));
    if (o.fvg) L.push("➕ con FVG sin llenar " + fmt(m, o.fvg.bot) + "–" + fmt(m, o.fvg.top));
    if (o.vol) L.push("🔊 la vela siguiente al OB trajo " + o.vol.rel.toFixed(1) + "× el volumen normal");
  }
  return L;
};
export function alertText(m, it, p, now = Date.now()) {
  const sn = sessionOf(now), buy = it.lv.side === "L", L = [(buy ? "🟢 " : "🔴 ") + MN[m] + " en el " + LVN[it.lv.id] + " · nivel " + fmt(m, it.lv.px) + " · precio " + fmt(m, p) + " (15m) · " + horaPR(now) + " PR" + (sn ? " · sesión " + sn.name : "")];
  L.push(...comps(m, it));
  L.push("Lado del setup: " + (buy ? "compra (rebote desde mínimo)" : "venta (rechazo desde alto)"));
  L.push("-# Información, no señal de entrada: ninguna regla de nivel + barrido pasó la prueba con costo. La decisión es tuya.");
  return L.join("\n");
}
export function arriveText(m, it, p, now = Date.now()) {
  const sn = sessionOf(now);
  return "📍 " + MN[m] + " llegó al " + LVN[it.lv.id] + " · nivel " + fmt(m, it.lv.px) + " · precio " + fmt(m, p) + " (" + pc(it.dist) + ") · " + horaPR(now) + " PR" + (sn ? " · sesión " + sn.name : "");
}
export function statusText(res, title) {
  const L = [title];
  for (const m of RMKTS) {
    const r = res[m];
    if (!r || r.err) { L.push("⚪ " + MN[m] + " · sin dato (" + ((r && r.err) || "?") + ")"); continue; }
    const at = r.items.filter((i) => i.near), rec = r.items.filter((i) => i.touched && !i.near), act = r.items.filter((i) => i.active);
    if (at.length || rec.length) {
      L.push((at.length ? "📍 **" : "🕘 **") + MN[m] + " " + fmt(m, r.p) + "**" + (at.length ? " · EN " + at.map((i) => LVN[i.lv.id] + " " + fmt(m, i.lv.px)).join(" y ") : "") + (rec.length ? " · tocó " + rec.map((i) => LVN[i.lv.id] + " " + fmt(m, i.lv.px) + " hace " + i.ago + " min").join(" y ") : ""));
      const seen = new Set();
      for (const i of act) { const c = comps(m, i).join(" · "); if (c && !seen.has(c)) { seen.add(c); L.push("   " + (i.lv.side === "L" ? "🟢" : "🔴") + " " + c); } }
    } else {
      const up = r.items.filter((i) => i.lv.px > r.p).sort((a, b) => a.lv.px - b.lv.px)[0], dn = r.items.filter((i) => i.lv.px < r.p).sort((a, b) => b.lv.px - a.lv.px)[0];
      L.push("⚪ " + MN[m] + " " + fmt(m, r.p) + " · fuera de niveles" + (up ? " · arriba " + LVN[up.lv.id] + " " + fmt(m, up.lv.px) + " (" + pc(up.dist) + ")" : "") + (dn ? " · abajo " + LVN[dn.lv.id] + " " + fmt(m, dn.lv.px) + " (" + pc(dn.dist) + ")" : ""));
    }
  }
  L.push("-# Niveles: máx./mín. de ayer, de la semana pasada y del mes pasado. Setups: barrido, OB, OB+FVG, OB+volumen, en 15m.");
  L.push("-# Wallets (Hyperliquid, BTC y SOL): " + hlStatus());
  return L.join("\n");
}

// Tablero de zonas: cada nivel con lo cerca que está en % (el más cercano primero). Solo a pedido: "radar zonas" en #agent (no se publica solo).
export const ZMKTS = ["YM", "XAU", "NQ"];
export function zonesText(res, title) {
  const L = [title];
  for (const m of ZMKTS) {
    const r = res[m];
    if (!r || r.err) { L.push("⚪ **" + MN[m] + "** · sin dato (" + ((r && r.err) || "?") + ")"); continue; }
    L.push("**" + MN[m] + " " + fmt(m, r.p) + "**");
    for (const i of r.items.slice().sort((a, b) => Math.abs(a.dist) - Math.abs(b.dist)))
      L.push((i.near ? "📍 " : i.lv.px > r.p ? "🔺 " : "🔻 ") + LVN[i.lv.id] + " " + fmt(m, i.lv.px) + " · " + (i.near ? "EN la zona (" : "a ") + Math.abs(i.dist * 100).toFixed(2) + "% " + (i.lv.px > r.p ? "arriba" : "abajo") + (i.near ? ")" : ""));
  }
  L.push("-# Zonas: máx./mín. de ayer, de la semana pasada y del mes pasado. El % es la distancia del precio a cada zona.");
  return L.join("\n");
}

// ---------- datos ----------
async function yahoo15(m) {
  const sym = m === "NQ" ? "NQ=F" : "YM=F";
  const r = await fetch("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(sym) + "?interval=15m&range=1mo", { headers: UA, signal: AbortSignal.timeout(15000) });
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
    try { K = await yahoo15(m); }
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
export const aplusText = (m, it, o) => "⭐ **A++** " + MN[m] + " · " + (o.side === "buy" ? "compra" : "venta") + " de " + (o.usd / 1e6).toFixed(1) + " millones a " + fmt(m, o.price) + " (" + horaPR(o.t) + " PR) justo en el " + LVN[it.lv.id] + " " + fmt(m, it.lv.px) + (it.sweep ? " con barrido" : "") + (it.setup ? " y OB" + (it.setup.fvg ? "+FVG" : "") + (it.setup.vol ? "+volumen" : "") : "") + "\n-# Orden real de Binance (≥ $5M). Información, no señal: la confluencia con órdenes aún no se ha medido.";

// La misma wallet con $3M o más NETOS a favor del setup dentro de la zona, en la última hora (Hyperliquid: ahí cada operación trae la wallet).
const zoneOf = (it, band) => Math.max(band * 3, Math.abs(it.lv.px) * 0.0015);
export function walletBig(m, it, band, now = Date.now(), store) {
  if (!SYMS[m] || SYMS[m].ch !== "crypto") return null;
  return walletFlow(m, it.lv.side === "L" ? "buy" : "sell", it.lv.px, zoneOf(it, band), now, store);
}
const shortW = (w) => w.length > 12 ? w.slice(0, 6) + "…" + w.slice(-4) : w;
export const walletText = (m, it, w) => "⭐ **A++** " + MN[m] + " · la misma wallet (" + shortW(w.wallet) + ") " + (w.side === "buy" ? "compró" : "vendió") + " " + (w.usd / 1e6).toFixed(1) + " millones netos cerca de " + fmt(m, w.price) + " en la última hora, justo en el " + LVN[it.lv.id] + " " + fmt(m, it.lv.px) + (it.sweep ? " con barrido" : "") + (it.setup ? " y OB" + (it.setup.fvg ? "+FVG" : "") + (it.setup.vol ? "+volumen" : "") : "") + "\n-# Wallet real de Hyperliquid (≥ $" + HP.walletUsd / 1e6 + "M netos: compras menos ventas). Información, no señal: esta confluencia aún no se ha medido.";

// ---------- publicación ----------
export const RN = { err: "", sent: 0 };
// Va al canal que ya existe: #sesion-ny (New York Session). sesPost usa el webhook o el bot, como el resto de ese canal.
const post = async (txt) => { const f = SES.failed; await sesPost(txt); if (SES.failed > f) throw new Error(SES.lastErr || "no pude escribir en #sesion-ny"); RN.sent++; };
const state = (now) => { const d = nyDate(now); let s = kvGet("radarNy", null); if (!s || s.date !== d) s = { date: d, done: {}, last: {} }; return s; };
function logSetup(m, it, p, t, extra = {}) { const a = kvGet("radarLog", []) || []; a.push({ t, m, lv: it.lv.id, px: it.lv.px, p, ses: (sessionOf(t) || {}).id, sweep: !!it.sweep, ob: !!it.setup, fvg: !!(it.setup && it.setup.fvg), vol: !!(it.setup && it.setup.vol), ...extra }); kvSet("radarLog", a.slice(-400)); }
const lastRes = {};   // último análisis por mercado (para revisar las órdenes grandes cada minuto en cripto)

// Cada minuto, dentro de Asia, Londres o Nueva York. El canal solo habla cuando el precio llega a un nivel (nada de tableros programados).
export async function radarTick(now = Date.now()) {
  if (!(ENV.hooks.sesion || (ENV.botToken && ENV.sesionChannelId)) || kvGet("radarOff", false) || !inWindow(now)) return;
  const s = state(now), boundary = Math.floor(now / RP.tf) * RP.tf, sid = (sessionOf(now) || {}).id;
  try {
    for (const m of RMKTS) {
      if (s.last[m] >= boundary || now - boundary < 20000) continue;   // una revisión por vela, con 20 s de margen
      let r; try { r = analyze(await k15(m, now), now); } catch (err) { log("Radar", m, err.message); continue; }
      if (r.last + RP.tf < boundary) continue;   // la vela nueva aún no aparece: se reintenta
      s.last[m] = boundary; lastRes[m] = r;
      for (const it of r.items) {
        const k = m + "|" + it.lv.id + "|" + sid;   // una vez por zona y por sesión: un aviso de llegada y, si aparece, un aviso de setup
        if ((it.sweep || it.setup) && !s.done[k + "|set"]) { s.done[k + "|set"] = 1; s.done[k + "|arr"] = 1; kvSet("radarNy", s); logSetup(m, it, r.p, now); await post(alertText(m, it, r.p, now)); }
        else if (it.touched && !s.done[k + "|arr"]) { s.done[k + "|arr"] = 1; kvSet("radarNy", s); await post(arriveText(m, it, r.p, now)); }
      }
    }
    // Cripto: orden de $5M+ a favor, cada minuto sobre el último análisis (sin esperar a la vela siguiente).
    for (const m of ["BTC", "SOL"]) {
      const r = lastRes[m]; if (!r || r.err) continue;
      for (const it of r.items) {
        if (!it.active) continue;
        const o = bigOrders(m, it, r.band, now); if (!o) continue;
        const k = m + "|" + it.lv.id + "|app|" + o.t; if (s.done[k]) continue;
        s.done[k] = 1; kvSet("radarNy", s); logSetup(m, it, r.p, now, { aplus: true, big: o.usd }); await post(aplusText(m, it, o));
      }
      for (const it of r.items) {   // misma wallet ≥ $3M netos en la zona (una vez por wallet, nivel y día)
        if (!it.active) continue;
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
  const m = /^radar(?:\s+ny)?(?:\s+(zonas|oro|xau|gold|btc|bitcoin|sol|solana|nasdaq|nq|dow|us30|ym|apagar|encender|res[uú]menes?\s+(?:apagar|encender)))?$/.exec(ql);
  if (!m) return null;
  const w = m[1];
  if (w && /^(apagar|encender|res)/.test(w)) {
    if (!admin) return Promise.resolve("Solo el dueño del servidor puede cambiar el radar.");
    const on = /encender/.test(w);
    if (/^res/.test(w)) { kvSet("sesQuiet", !on); return Promise.resolve("Resúmenes programados de #sesion-ny " + (on ? "encendidos (9:00 AM, apertura, cada hora y cierre)." : "apagados: el canal solo habla cuando el precio llega a una zona.")); }
    kvSet("radarOff", !on); return Promise.resolve("Radar NY " + (on ? "encendido" : "apagado") + ".");
  }
  if (w === "zonas") return radarAll(Date.now(), ZMKTS).then((r) => zonesText(r, "🗺️ **Zonas ahora** · " + horaPR(Date.now()) + " PR")).catch((e) => "No pude armar las zonas: " + e.message);
  const only = w ? [/oro|xau|gold/.test(w) ? "XAU" : /btc|bitcoin/.test(w) ? "BTC" : /sol/.test(w) ? "SOL" : /nasdaq|nq/.test(w) ? "NQ" : "YM"] : null;
  const sn = sessionOf();
  return radarAll(Date.now(), only).then((r) => statusText(r, "🧭 **Radar ahora** · " + horaPR(Date.now()) + " PR" + (sn ? " · sesión " + sn.name : " · fuera de Asia, Londres y Nueva York (no se mandan avisos)"))).catch((e) => "No pude armar el radar: " + e.message);
}

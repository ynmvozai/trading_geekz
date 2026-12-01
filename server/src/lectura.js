// v4.46 · LECTURA tipo Copilot: lee el gráfico como el AI Copilot de TradingView (rango, estructura, premium/descuento,
// FVG, OB, confluencias, veredicto) y saca las ZONAS del día para el híbrido y los agentes de entrada.
// Cálculo propio con velas de Binance (sin IA). Comando en #agent: "lectura oro", "lectura btc 4h", "lectura".
import { ENV, SYMS, NAMES } from "./config.js";
import { klinesRaw } from "./binance.js";
import { botPostId, ensureChannel } from "./discord.js";
import { kvGet, kvSet } from "./store.js";
import { etParts, prParts, log } from "./util.js";

const TFS = { "15m": 900, "30m": 1800, "1h": 3600, "4h": 14400 };
export const LP = { win: 40, ctx: 120, piv: 2, fvgLook: 60, fvgMin: 0.2 };

// ---------- indicadores ----------
const ema = (a, n) => { const k = 2 / (n + 1), o = []; let e = a[0]; for (const x of a) { e = x * k + e * (1 - k); o.push(e); } return o; };
const sma = (a, n) => a.map((_, i) => (i + 1 < n ? NaN : a.slice(i + 1 - n, i + 1).reduce((s, x) => s + x, 0) / n));
function rsi(c, n = 14) {
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  return l === 0 ? 100 : 100 - 100 / (1 + g / l);
}
function atr(K, n = 14) {
  const tr = K.map((k, i) => (i ? Math.max(k[2] - k[3], Math.abs(k[2] - K[i - 1][4]), Math.abs(k[3] - K[i - 1][4])) : k[2] - k[3]));
  return tr.slice(-n).reduce((s, x) => s + x, 0) / n;
}
function stoch(K, n = 14, sk = 3, sd = 3) {
  const raw = K.map((_, i) => { if (i + 1 < n) return NaN; const w = K.slice(i + 1 - n, i + 1), hh = Math.max(...w.map((x) => x[2])), ll = Math.min(...w.map((x) => x[3])); return hh === ll ? 50 : ((K[i][4] - ll) / (hh - ll)) * 100; });
  const k = sma(raw.map((x) => (isNaN(x) ? 50 : x)), sk), d = sma(k.map((x) => (isNaN(x) ? 50 : x)), sd);
  return { k: k[k.length - 1], d: d[d.length - 1] };
}

// ---------- estructura ----------
export function pivots(K, p = LP.piv) {
  const hi = [], lo = [];
  for (let i = p; i < K.length - p; i++) {
    const w = K.slice(i - p, i + p + 1);
    if (K[i][2] === Math.max(...w.map((x) => x[2]))) hi.push({ i, px: K[i][2], t: K[i][0] });
    if (K[i][3] === Math.min(...w.map((x) => x[3]))) lo.push({ i, px: K[i][3], t: K[i][0] });
  }
  return { hi, lo };
}
// Recorre las velas: un cierre que rompe el último máximo/mínimo de swing es BOS si va con la tendencia y CHoCH si la cambia.
export function structure(K, p = LP.piv) {
  const { hi, lo } = pivots(K, p);
  let trend = 0, ev = null, h = null, l = null, hiI = 0, loI = 0;
  for (let i = 0; i < K.length; i++) {
    while (hiI < hi.length && hi[hiI].i + p <= i) h = hi[hiI++];
    while (loI < lo.length && lo[loI].i + p <= i) l = lo[loI++];
    const c = K[i][4];
    if (h && c > h.px && (!ev || ev.lvl !== h.px)) { ev = { type: trend === -1 ? "CHoCH" : "BOS", dir: 1, lvl: h.px, i, from: l ? l.px : null, fromI: l ? l.i : null }; trend = 1; }
    if (l && c < l.px && (!ev || ev.lvl !== l.px)) { ev = { type: trend === 1 ? "CHoCH" : "BOS", dir: -1, lvl: l.px, i, from: h ? h.px : null, fromI: h ? h.i : null }; trend = -1; }
  }
  return { trend, ev, hi, lo };
}
export function fvgs(K, look = LP.fvgLook, minA = LP.fvgMin) {
  const a = atr(K), out = [], n = K.length;
  for (let k = Math.max(2, n - look); k < n; k++) {
    let z = null;
    if (K[k][3] > K[k - 2][2] && K[k][3] - K[k - 2][2] >= minA * a) z = { side: 1, bot: K[k - 2][2], top: K[k][3], t: K[k][0] };
    if (K[k][2] < K[k - 2][3] && K[k - 2][3] - K[k][2] >= minA * a) z = { side: -1, bot: K[k][2], top: K[k - 2][3], t: K[k][0] };
    if (!z) continue;
    const after = K.slice(k + 1);
    const filled = z.side > 0 ? after.some((x) => x[4] < z.bot) : after.some((x) => x[4] > z.top);
    if (!filled) out.push(z);
  }
  return out;
}
// OB: última vela contraria antes del impulso que hizo el último BOS/CHoCH.
export function orderBlock(K, ev) {
  if (!ev || ev.fromI == null) return null;
  for (let i = ev.i; i >= Math.max(0, ev.fromI - 1); i--) {
    const bull = K[i][4] > K[i][1];
    if (ev.dir > 0 && !bull) return { side: 1, bot: K[i][3], top: K[i][2], t: K[i][0] };
    if (ev.dir < 0 && bull) return { side: -1, bot: K[i][3], top: K[i][2], t: K[i][0] };
  }
  return null;
}

// ---------- lectura completa (pura) ----------
// K: velas de la temporalidad (≥ 220, [t,o,h,l,c,v]); K4: velas de 4H (contexto, opcional); D: diarias (niveles); W: semanales.
export function lectura(K, { K4 = null, D = null, W = null } = {}) {
  const n = K.length, C = K.map((k) => k[4]), last = C[n - 1];
  const w = K.slice(-LP.win), wh = Math.max(...w.map((x) => x[2])), wl = Math.min(...w.map((x) => x[3]));
  const ctx = K.slice(-LP.ctx), ch = Math.max(...ctx.map((x) => x[2])), cl = Math.min(...ctx.map((x) => x[3])), eq = (ch + cl) / 2;
  const pos = wh === wl ? 0.5 : (last - wl) / (wh - wl);
  const st = structure(K), F = fvgs(K), ob = orderBlock(K, st.ev);
  const e20 = ema(C, 20).at(-1), e50 = ema(C, 50).at(-1), s200 = sma(C, 200).at(-1);
  const m12 = ema(C, 12), m26 = ema(C, 26), macd = m12.map((x, i) => x - m26[i]), sig = ema(macd, 9), hist = macd.at(-1) - sig.at(-1);
  const r = rsi(C), so = stoch(K);
  const vAvg = K.slice(-60, -LP.win).reduce((s, x) => s + x[5], 0) / Math.max(1, 60 - LP.win), vWin = w.reduce((s, x) => s + x[5], 0) / LP.win, vRel = vAvg ? vWin / vAvg : 1;
  const above = [last > e20, last > e50, !isNaN(s200) && last > s200].filter(Boolean).length;
  const S = [];
  const add = (name, val, txt) => S.push({ name, val, txt });
  add("Estructura", st.trend, st.ev ? st.ev.type + (st.ev.dir > 0 ? " alcista" : " bajista") + " en " + st.ev.lvl : "sin ruptura clara");
  add("Medias", above === 3 ? 1 : above === 0 ? -1 : 0, "precio " + (above === 3 ? "encima de" : above === 0 ? "debajo de" : "entre") + " EMA20/EMA50/SMA200");
  add("MACD", macd.at(-1) > sig.at(-1) && hist > 0 ? 1 : macd.at(-1) < sig.at(-1) && hist < 0 ? -1 : 0, "histograma " + (hist >= 0 ? "+" : "") + hist.toFixed(2));
  add("RSI 14", r > 55 ? 1 : r < 45 ? -1 : 0, r.toFixed(1) + (r > 70 ? " sobrecompra" : r < 30 ? " sobreventa" : ""));
  add("Estocástico", so.k > so.d && so.k < 80 ? 1 : so.k < so.d && so.k > 20 ? -1 : 0, "%K " + so.k.toFixed(1) + " vs %D " + so.d.toFixed(1));
  add("Volumen", 0, vRel.toFixed(2) + "× el promedio anterior");
  add("Posición en rango", pos > 0.7 ? -1 : pos < 0.3 ? 1 : 0, Math.round(pos * 100) + "% del rango de " + LP.win + " velas" + (last > eq ? " · premium" : " · descuento"));
  let c4 = null;
  if (K4 && K4.length > 30) { c4 = structure(K4).trend; add("Tendencia 4H", c4, c4 > 0 ? "alcista" : c4 < 0 ? "bajista" : "sin definir"); }
  const bull = S.filter((s) => s.val > 0).length, bear = S.filter((s) => s.val < 0).length, neu = S.length - bull - bear, diff = bull - bear;
  const verdict = diff >= 2 ? "ALCISTA" : diff <= -2 ? "BAJISTA" : diff > 0 ? "MIXTO con sesgo alcista" : diff < 0 ? "MIXTO con sesgo bajista" : "NEUTRAL";
  const conf = Math.abs(diff) >= 4 ? "alta" : Math.abs(diff) >= 2 ? "media" : "baja";
  // zonas: compra debajo del precio, venta encima; liquidez para metas
  const demand = [...F.filter((z) => z.side > 0 && z.top < last).map((z) => ({ ...z, kind: "FVG" })), ...(ob && ob.side > 0 && ob.top < last ? [{ ...ob, kind: "OB" }] : [])].sort((a, b) => b.top - a.top).slice(0, 3);
  const supply = [...F.filter((z) => z.side < 0 && z.bot > last).map((z) => ({ ...z, kind: "FVG" })), ...(ob && ob.side < 0 && ob.bot > last ? [{ ...ob, kind: "OB" }] : [])].sort((a, b) => a.bot - b.bot).slice(0, 3);
  const liq = [];
  if (D && D.length >= 2) { const p = D[D.length - 2]; liq.push({ name: "máx. de ayer", px: p[2] }, { name: "mín. de ayer", px: p[3] }); }
  if (W && W.length >= 2) { const p = W[W.length - 2]; liq.push({ name: "máx. semana pasada", px: p[2] }, { name: "mín. semana pasada", px: p[3] }); }
  liq.push({ name: "máx. del rango", px: wh }, { name: "mín. del rango", px: wl });
  const liqUp = liq.filter((x) => x.px > last).sort((a, b) => a.px - b.px)[0] || null, liqDn = liq.filter((x) => x.px < last).sort((a, b) => b.px - a.px)[0] || null;
  return { last, wh, wl, pos, eq, st, ob, F, S, bull, bear, neu, verdict, conf, demand, supply, liqUp, liqDn, c4, vRel };
}

const fx = (v, sym) => Number(v).toLocaleString("en-US", { maximumFractionDigits: SYMS[sym]?.dec ?? 2, minimumFractionDigits: 0 });
const zt = (z, sym) => z.kind + " " + fx(z.bot, sym) + "–" + fx(z.top, sym);
export function lecturaText(sym, tf, L) {
  const ic = (v) => (v > 0 ? "🟢" : v < 0 ? "🔴" : "⚪");
  return [
    "🧠 **Lectura " + NAMES[sym] + " · " + tf + "** · " + fx(L.last, sym),
    "Rango " + LP.win + " velas: " + fx(L.wl, sym) + " – " + fx(L.wh, sym) + " · precio al " + Math.round(L.pos * 100) + "% · equilibrio " + fx(L.eq, sym) + " (" + (L.last > L.eq ? "premium" : "descuento") + ")",
    ...L.S.map((s) => ic(s.val) + " " + s.name + ": " + s.txt),
    "**Veredicto: " + L.verdict + "** (" + L.bull + " alcistas, " + L.bear + " bajistas, " + L.neu + " neutral) · confianza " + L.conf,
    "📍 Zonas de compra: " + (L.demand.length ? L.demand.map((z) => zt(z, sym)).join(" · ") : "ninguna cerca"),
    "📍 Zonas de venta: " + (L.supply.length ? L.supply.map((z) => zt(z, sym)).join(" · ") : "ninguna cerca"),
    "🎯 Liquidez: arriba " + (L.liqUp ? L.liqUp.name + " " + fx(L.liqUp.px, sym) : "—") + " · abajo " + (L.liqDn ? L.liqDn.name + " " + fx(L.liqDn.px, sym) : "—"),
    "-# Lectura automática (no es señal). La dirección la decides tú; el híbrido opera a favor.",
  ].join("\n");
}

const kl = async (sym, iv, n) => (await klinesRaw(SYMS[sym].label, iv, n)).filter((k) => k[6] < Date.now()).map((k) => [k[0], +k[1], +k[2], +k[3], +k[4], +k[5]]);
export async function lecturaDe(sym, tf = "1h") {
  const [K, K4, D, W] = await Promise.all([kl(sym, tf, 300), kl(sym, "4h", 200), kl(sym, "1d", 5), kl(sym, "1w", 3)]);
  const L = lectura(K, { K4, D, W });
  const s = kvGet("lecturas", {}) || {}; s[sym + "|" + tf] = { t: Date.now(), verdict: L.verdict, demand: L.demand, supply: L.supply, liqUp: L.liqUp, liqDn: L.liqDn }; kvSet("lecturas", s);
  return { L, text: lecturaText(sym, tf, L) };
}

// Comando: "lectura", "lectura oro", "lectura btc 4h". Devuelve promesa de texto o null.
export function lecturaCommand(ql) {
  const m = /^lectura(?:\s+(oro|xau|gold|btc|bitcoin|sol|solana))?(?:\s+(15m|30m|1h|4h))?$/.exec(ql);
  if (!m) return null;
  const sym = m[1] ? (/btc|bitcoin/.test(m[1]) ? "BTC" : /sol/.test(m[1]) ? "SOL" : "XAU") : null, tf = m[2] || "1h";
  return (async () => {
    const syms = sym ? [sym] : ["XAU", "BTC"];
    const out = [];
    for (const s of syms) out.push((await lecturaDe(s, tf)).text);
    return out.join("\n\n");
  })().catch((e) => "No pude leer el gráfico: " + e.message);
}

// Publicación automática en #lectura: 9:00 AM ET (lun–vie) y 9:30 PM PR (dom–jue), oro y BTC en 1H.
export const LT = { err: "", chan: null };
async function chan() {
  if (LT.chan) return LT.chan;
  const id = kvGet("lecturaChannel", null) || (await ensureChannel("lectura", "Lectura tipo Copilot antes de NY y de la sesión de las 10 PM: estructura, confluencias y zonas del día", ENV.indicesChannelId));
  kvSet("lecturaChannel", id); LT.chan = id; return id;
}
export function lecturaDue(now = Date.now()) {
  const e = etParts(now), p = prParts(now);
  if (["Mon", "Tue", "Wed", "Thu", "Fri"].includes(e.weekday) && e.hour === 9 && e.minute < 5) return "NY " + e.date;
  if (["Sun", "Mon", "Tue", "Wed", "Thu"].includes(p.weekday) && p.hour === 21 && p.minute >= 30 && p.minute < 35) return "10PM " + p.date;
  return null;
}
export async function lecturaTick(now = Date.now()) {
  if (!ENV.botToken || kvGet("lecturaOff", false)) return;
  const key = lecturaDue(now); if (!key || kvGet("lecturaLast", "") === key) return;
  kvSet("lecturaLast", key);
  try {
    const parts = [];
    for (const s of ["XAU", "BTC"]) parts.push((await lecturaDe(s, "1h")).text);
    await botPostId(await chan(), "**Antes de la sesión " + key.split(" ")[0] + "**\n\n" + parts.join("\n\n"));
    LT.err = "";
  } catch (e) { LT.err = e.message; log("Lectura:", e.message); }
}

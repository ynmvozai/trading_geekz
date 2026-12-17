// v4.44 · HÍBRIDO (papel): Yasser pone la dirección del día; el bot solo opera a favor, con riesgo fijo,
// suma posiciones únicamente cuando ya va ganando, un stop común que solo se ajusta a favor y límite de pérdida.
// Reglas en REGLAS_HIBRIDO.md. Precios: Binance futuros (oro XAUUSDT, BTCUSDT). No envía órdenes reales.
import { ENV, SYMS } from "./config.js";
import { klinesRaw } from "./binance.js";
import { botPostId, ensureChannel } from "./discord.js";
import { kvGet, kvSet } from "./store.js";
import { etParts, prParts, log, quietHours } from "./util.js";

const M5 = 300000, MIN = 60000;
export const HB_SYMS = ["XAU", "BTC"];
export const HP = {
  wait: 45,          // minutos de espera al abrir la sesión (3 velas de 15 min)
  swing: 6,          // velas de 5 min para el stop (mínimo/máximo reciente)
  buf: 0.0005,       // colchón del stop
  minRisk: 0.0015, maxRisk: 0.012,
  maxEntries: 3,     // entrada inicial + 2 sumas
  addAt: 1,          // suma solo si el cierre va 1R (de la primera entrada) por encima de la última entrada
  maxLoss: -2,       // R neto por sesión y mercado: al llegar, no entra más
  cost: { XAU: ["pts", 0.14], BTC: ["pct", 0.001] },
};
const NM = { XAU: "Oro", BTC: "BTC" };
const f = (v, s) => Number(v).toLocaleString("en-US", { maximumFractionDigits: s === "XAU" ? 2 : 0 });
const DIRW = (d) => (d > 0 ? "COMPRA" : d < 0 ? "VENTA" : "NADA");

// ---------- reloj de sesiones ----------
function etToUtc(dateStr, mins) { // fecha de NY "YYYY-MM-DD" + minutos del día → epoch
  const base = Date.parse(dateStr + "T00:00:00Z");
  for (const off of [4, 5]) { const t = base + (mins + off * 60) * MIN, p = etParts(t); if (p.date === dateStr && p.hour * 60 + p.minute === mins) return t; }
  return null;
}
// Puerto Rico es UTC−4 todo el año.
const prToUtc = (dateStr, mins) => Date.parse(dateStr + "T00:00:00Z") + (mins + 240) * MIN;
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri"];
// Sesión que contiene t (o que terminó hace menos de `grace` ms). NY 9:30–12:30 ET (lun–vie); 10 PM 22:00–01:00 PR (dom–jue).
export function sessionAt(t, grace = 0) {
  const e = etParts(t);
  if (WD.includes(e.weekday)) {
    const s = etToUtc(e.date, 570);
    if (s && t >= s && t < s + 180 * MIN + grace) return { name: "NY", start: s, end: s + 180 * MIN, key: "NY " + e.date };
  }
  for (const back of [0, 1]) {
    const p = prParts(t - back * 86400000), s = prToUtc(p.date, 22 * 60);
    if (["Sun", "Mon", "Tue", "Wed", "Thu"].includes(p.weekday) && t >= s && t < s + 180 * MIN + grace) return { name: "10PM", start: s, end: s + 180 * MIN, key: "10PM " + p.date };
  }
  return null;
}
// El plan vale hasta la 1:00 AM de PR siguiente (cubre NY y la sesión de las 10 PM del mismo día).
export function planExpiry(t) {
  const p = prParts(t); let x = prToUtc(p.date, 60);
  if (x <= t) x += 86400000;
  return x;
}
export function activePlan(plans, t) {
  let p = null;
  for (const x of plans || []) if (x.t <= t && t < x.until) p = x;
  return p;
}

// ---------- simulación (pura, determinista) ----------
// plans: [{t, until, dir, meta?, zlo?, zhi?}] · K5: velas cerradas [[t,o,h,l,c]] desde antes de la sesión · win: {start,end}
export function simulate(plans, K5, win, sym) {
  const pos = [], closed = [], ev = [];
  let stop = null, dir = 0, R1 = 0, sesR = 0, touched = false, touchPlanT = null;
  const [ck, cv] = HP.cost[sym] || ["pct", 0.001];
  const close = (b, px, why) => {
    for (const p of pos.splice(0)) {
      const rb = (dir * (px - p.e)) / p.R, rn = rb - (ck === "pts" ? cv : cv * p.e) / p.R;
      sesR += rn; closed.push({ ...p, exit: px, rb, rn, t_end: b[0] + M5, why });
    }
    ev.push({ id: "c" + b[0], type: "cierre", t: b[0] + M5, px, why, dir });
    stop = null; dir = 0;
  };
  for (let j = HP.swing; j < K5.length; j++) {
    const b = K5[j], nC = closed.length;
    if (b[0] < win.start || b[0] + M5 > win.end) continue;
    const plan = activePlan(plans, b[0]), pd = plan ? plan.dir : 0;
    if (plan && plan.t !== touchPlanT) { touchPlanT = plan.t; touched = !(plan.zlo != null && plan.zhi != null); }
    if (plan && !touched && b[3] <= plan.zhi && b[2] >= plan.zlo) touched = true;
    // 1) plan cambió o se apagó: cerrar lo abierto al precio de apertura de la vela
    if (pos.length && pd !== dir) close(b, b[1], "cambio de plan");
    // 2) stop común y meta
    if (pos.length) {
      if (dir > 0 ? b[3] <= stop : b[2] >= stop) close(b, stop, "stop");
      else if (plan && plan.meta && (dir > 0 ? b[2] >= plan.meta : b[3] <= plan.meta)) close(b, plan.meta, "meta");
    }
    const last = b[0] + 2 * M5 > win.end;
    // 3) cierre de sesión
    if (pos.length && last) { close(b, b[4], "fin de sesión"); continue; }
    if (pos.length) { // el stop solo se ajusta a favor, con el extremo de las últimas velas
      const sw = K5.slice(j - HP.swing + 1, j + 1), ns = dir > 0 ? Math.min(...sw.map((x) => x[3])) * (1 - HP.buf) : Math.max(...sw.map((x) => x[2])) * (1 + HP.buf);
      if (dir > 0 ? ns > stop : ns < stop) { stop = ns; ev.push({ id: "s" + b[0], type: "stop", t: b[0] + M5, px: stop, dir }); }
    }
    // 4) entradas
    if (closed.length > nC) continue; // no re-entra en la misma vela de un cierre
    if (!pd || last || b[0] < win.start + HP.wait * MIN || sesR <= HP.maxLoss || !touched) continue;
    if (pos.length >= HP.maxEntries) continue;
    const trig = pd > 0 ? b[4] > K5[j - 1][2] : b[4] < K5[j - 1][3];
    if (!trig) continue;
    const sw = K5.slice(j - HP.swing + 1, j + 1), swStop = pd > 0 ? Math.min(...sw.map((x) => x[3])) * (1 - HP.buf) : Math.max(...sw.map((x) => x[2])) * (1 + HP.buf);
    const e = b[4];
    if (plan.meta && (pd > 0 ? e >= plan.meta : e <= plan.meta)) continue;
    if (!pos.length) {
      const R = Math.abs(e - swStop);
      if (R / e < HP.minRisk || R / e > HP.maxRisk) continue;
      dir = pd; stop = swStop; R1 = R;
      pos.push({ e, R, t: b[0] + M5, n: 1 });
      ev.push({ id: "e" + b[0], type: "entrada", t: b[0] + M5, px: e, stop, dir, n: 1 });
    } else {
      const lastE = pos[pos.length - 1].e;
      if (pd * (e - lastE) < HP.addAt * R1) continue;
      const ns = pd > 0 ? Math.max(stop, swStop) : Math.min(stop, swStop), R = Math.abs(e - ns);
      if (R / e < HP.minRisk || R / e > HP.maxRisk) continue;
      stop = ns;
      pos.push({ e, R, t: b[0] + M5, n: pos.length + 1 });
      ev.push({ id: "e" + b[0], type: "suma", t: b[0] + M5, px: e, stop, dir, n: pos.length });
    }
  }
  return { pos, closed, ev, stop, dir, sesR };
}

// ---------- estado y Discord ----------
const st = () => kvGet("hibrido", null) || { plans: { XAU: [], BTC: [] }, posted: {}, closed: [], sesgo: [], done: [] };
const save = (d) => {
  const cut = Date.now() - 3 * 86400000;
  for (const s of HB_SYMS) d.plans[s] = (d.plans[s] || []).filter((p) => p.until > cut);
  for (const k of Object.keys(d.posted)) if (!d.done.includes(k) && d.posted[k].t < cut) delete d.posted[k];
  if (d.closed.length > 2000) d.closed.length = 2000;
  if (d.sesgo.length > 1000) d.sesgo.length = 1000;
  if (d.done.length > 400) d.done = d.done.slice(-400);
  kvSet("hibrido", d);
};
export const HB = { err: "", chan: null, last: 0 };
async function chan() {
  if (HB.chan) return HB.chan;
  const id = kvGet("hibridoChannel", null) || (await ensureChannel("hibrido", "Híbrido en papel: Yasser pone la dirección (hb compra/venta oro|btc) y el bot opera solo a favor · reglas en REGLAS_HIBRIDO.md", ENV.indicesChannelId));
  kvSet("hibridoChannel", id); HB.chan = id; return id;
}
const kl = async (sym, start) => (await klinesRaw(SYMS[sym].label, "5m", 1000, start)).map((k) => [k[0], +k[1], +k[2], +k[3], +k[4]]);

function evText(sym, e, sim) {
  const w = DIRW(e.dir);
  if (e.type === "entrada") return "🤖 **HÍBRIDO · " + w + " " + NM[sym] + "** · entrada 1 en " + f(e.px, sym) + " · 🛑 stop " + f(e.stop, sym) + "\n-# Papel. Sigue tu dirección del día. Suma solo si va ganando.";
  if (e.type === "suma") return "➕ **Suma " + e.n + " · " + NM[sym] + "** en " + f(e.px, sym) + " · stop común sube a " + f(e.stop, sym);
  if (e.type === "stop") return null; // los ajustes de stop no se publican (ruido); se ven en hb estado
  const rs = sim.closed.filter((c) => c.t_end === e.t), rn = rs.reduce((a, c) => a + c.rn, 0);
  return (rn > 0 ? "✅" : "❌") + " **Cierre " + NM[sym] + "** (" + e.why + ") en " + f(e.px, sym) + " · " + rs.length + " posición(es) · " + (rn >= 0 ? "+" : "") + rn.toFixed(2) + "R con costo";
}

export function setPlan(sym, dir, opts = {}, now = Date.now()) {
  const d = st();
  const p = { t: Math.floor(now / M5) * M5 + M5, until: planExpiry(now), dir, ...opts };
  d.plans[sym] = (d.plans[sym] || []).filter((x) => x.until > now).map((x) => (x.until > p.t ? { ...x, until: p.t } : x));
  d.plans[sym].push(p); save(d);
  return p;
}

// Cada 20 s: cuando cierra una vela de 5 min, recalcula la sesión de cada mercado y publica lo nuevo.
export async function hbTick(now = Date.now()) {
  if (kvGet("hibridoOff", false) || !ENV.botToken) return;
  const barClose = Math.floor(now / M5) * M5;
  if (now - barClose < 15000 || HB.last === barClose) return;
  HB.last = barClose;
  const d = st();
  try {
    for (const sym of HB_SYMS) {
      const win = sessionAt(barClose - 1, 10 * MIN); if (!win) continue;
      const key = sym + "|" + win.key; if (d.done.includes(key)) continue;
      const plans = d.plans[sym] || [];
      if (!plans.some((p) => p.until > win.start && p.t < win.end)) continue;
      const K = (await kl(sym, win.start - (HP.swing + 2) * M5)).filter((b) => b[0] + M5 <= barClose);
      const sim = simulate(plans, K, win, sym);
      d.posted[key] = d.posted[key] || { t: win.start, ids: [] };
      for (const e of sim.ev) {
        if (d.posted[key].ids.includes(e.id)) continue;
        d.posted[key].ids.push(e.id);
        const txt = evText(sym, e, sim);
        if (txt && !quietHours()) await botPostId(await chan(), txt).catch((x) => { HB.err = "Discord: " + x.message; });
      }
      if (barClose >= win.end) { // sesión terminada: guardar trades y medir la dirección
        d.closed.unshift(...sim.closed.map((c) => ({ ...c, sym, ses: win.key })));
        const inSes = K.filter((b) => b[0] >= win.start && b[0] + M5 <= win.end), pl = activePlan(plans, win.start) || plans.find((p) => p.t < win.end && p.until > win.start);
        if (inSes.length && pl && pl.dir) {
          const o = inSes[0][1], c = inSes[inSes.length - 1][4];
          d.sesgo.unshift({ sym, ses: win.key, dir: pl.dir, mov: (pl.dir * (c - o)) / o, ok: pl.dir * (c - o) > 0 });
        }
        d.done.push(key);
      }
      save(d);
    }
    HB.err = "";
  } catch (e) { HB.err = e.message; log("Híbrido:", e.message); }
}

export function hbRecord(d = st()) {
  const s = d.sesgo, n = s.length, ok = s.filter((x) => x.ok).length;
  const c = d.closed, rn = c.reduce((a, x) => a + x.rn, 0);
  return "🧭 Tu dirección: " + (n ? ok + " de " + n + " sesiones a favor (" + Math.round((ok / n) * 100) + "%)" : "sin sesiones medidas todavía") +
    "\n🤖 Bot en papel: " + c.length + " posiciones · " + (c.length ? (rn >= 0 ? "+" : "") + rn.toFixed(2) + "R total · " + (rn / c.length >= 0 ? "+" : "") + (rn / c.length).toFixed(2) + "R promedio con costo" : "sin trades todavía") +
    (n < 30 ? "\n-# Para juzgar tu dirección hacen falta 30 sesiones o más." : "");
}
export function hbEstado(now = Date.now()) {
  const d = st(), L = [];
  for (const sym of HB_SYMS) {
    const p = activePlan(d.plans[sym], now + M5);
    L.push(NM[sym] + ": " + (p ? DIRW(p.dir) + (p.meta ? " · meta " + f(p.meta, sym) : "") + (p.zlo != null ? " · zona " + f(p.zlo, sym) + "–" + f(p.zhi, sym) : "") : "sin plan"));
  }
  const w = sessionAt(now);
  return (kvGet("hibridoOff", false) ? "⏸️ Híbrido apagado" : "✅ Híbrido encendido") + (HB.err ? " · ⚠️ " + HB.err : "") +
    "\n" + L.join("\n") + "\nSesión ahora: " + (w ? w.name : "ninguna") + "\n" + hbRecord(d);
}

const symW = (w) => (/btc|bitcoin/.test(w) ? "BTC" : "XAU");
const num = (x) => +String(x).replace(/,/g, "");
function parseOpts(rest) {
  const opts = {}, mt = /(?:meta|objetivo|target|tp|hasta)\s+(?:el\s+|la\s+)?([\d][\d.,]{2,})/.exec(rest), zn = /zona\s+(?:de\s+)?([\d][\d.,]{2,})\s*(?:-|–|a|y|\s)\s*([\d][\d.,]{2,})/.exec(rest);
  if (mt) opts.meta = num(mt[1]);
  if (zn) { opts.zlo = Math.min(num(zn[1]), num(zn[2])); opts.zhi = Math.max(num(zn[1]), num(zn[2])); }
  return opts;
}
function planReply(sym, dir, opts) {
  if (!dir) return "⏹️ " + NM[sym] + ": sin dirección. Si había posiciones en papel, se cierran en la próxima vela.";
  return "🧭 " + NM[sym] + ": **" + DIRW(dir) + "** hasta la 1:00 AM" + (opts.meta ? " · meta " + f(opts.meta, sym) : "") + (opts.zlo != null ? " · primero debe tocar " + f(opts.zlo, sym) + "–" + f(opts.zhi, sym) : "") +
    "\nEl bot opera solo a favor en NY (9:30–12:30 ET) y en la de las 10 PM, después de las 3 primeras velas de 15 min. Avisos en #hibrido.";
}
export function applyPlan(sym, dir, opts, now = Date.now()) {
  setPlan(sym, dir, opts, now);
  let extra = "";
  const L = (kvGet("lecturas", {}) || {})[sym + "|1h"];
  if (dir && L && now - L.t < 12 * 3600000 && opts.zlo == null) {
    const z = (dir > 0 ? L.demand : L.supply)[0], liq = dir > 0 ? L.liqUp : L.liqDn;
    if (z) extra += "\n-# Lectura 1H: zona " + (dir > 0 ? "de compra " : "de venta ") + z.kind + " " + f(z.bot, sym) + "–" + f(z.top, sym) + (liq ? " · liquidez " + liq.name + " " + f(liq.px, sym) : "") + ". Si la quieres, dímelo: \"" + (sym === "BTC" ? "btc" : "oro") + " en " + (dir > 0 ? "compra" : "venta") + ", zona " + Math.round(z.bot) + " a " + Math.round(z.top) + (liq ? ", meta " + Math.round(liq.px) : "") + "\".";
  }
  return planReply(sym, dir, opts) + extra;
}

// v4.45 · Lenguaje normal: "hoy oro en venta, meta 4120", "voy largo en btc", "no operes oro hoy".
// Devuelve {sym, dir, opts, resumen} o null. Las preguntas no cuentan (esas van a TITO).
const BUY = /\b(compra|comprar|compras|compro|largo|largos|long|alcista|buy|subir|sube|arriba)\b/;
const SELL = /\b(venta|vender|ventas|vendo|corto|cortos|short|bajista|sell|bajar|baja|abajo)\b/;
const NONE = /\b(no operes|no operar|no entres|nada|neutral|fuera|cierra|cerrar|cierralo|ci[eé]rralo|det[eé]nte|p[aá]ralo)\b/;
export function hbNatural(ql) {
  const t = (ql || "").toLowerCase().trim();
  const m = /\b(oro|xau|gold|btc|bitcoin)\b/.exec(t);
  if (!m || /\?|^¿/.test(t) || /^(qu[eé]|c[oó]mo|crees|por qu[eé]|cu[aá]l|d[oó]nde|cu[aá]ndo|anali[zs]a|an[aá]lisis|dime|explica|muestra|zonas?|precio|flujo)(\s|,|$)/.test(t)) return null;
  const b = BUY.test(t), s = SELL.test(t), n = NONE.test(t);
  const dir = n && !b && !s ? 0 : b && !s ? 1 : s && !b ? -1 : null;
  if (dir == null) return null;
  const sym = symW(m[1]), opts = parseOpts(t.replace(/(\d),(\d{3})/g, "$1$2"));
  const resumen = NM[sym] + ": **" + DIRW(dir) + "**" + (opts.meta ? " · meta " + f(opts.meta, sym) : "") + (opts.zlo != null ? " · zona " + f(opts.zlo, sym) + "–" + f(opts.zhi, sym) : "");
  return { sym, dir, opts, resumen };
}
// Comandos de #agent que empiezan con "hb". Devuelve texto de respuesta o null si no es un comando híbrido.
export function hbCommand(ql, now = Date.now()) {
  if (!/^hb\b/.test(ql)) return null;
  if (/^hb (estado|status)?$/.test(ql) || ql === "hb") return hbEstado(now);
  if (/^hb (registro|resultados)$/.test(ql)) return hbRecord();
  if (/^hb (apagar|off)$/.test(ql)) { kvSet("hibridoOff", true); return "⏸️ Híbrido apagado. No entra ni publica nada. **hb encender** para volver."; }
  if (/^hb (encender|on)$/.test(ql)) { kvSet("hibridoOff", false); return "▶️ Híbrido encendido."; }
  if (/^hb ayuda$/.test(ql)) return HB_AYUDA;
  const m = /^hb (compra|venta|nada|cerrar)\s+(oro|xau|gold|btc|bitcoin)\b(.*)$/.exec(ql);
  if (!m) return "No entendí. Escríbeme normal, por ejemplo: **hoy oro en venta, meta 4120** · **voy largo en btc** · **no operes oro hoy** · **cómo va el híbrido**";
  const sym = symW(m[2]), dir = m[1] === "compra" ? 1 : m[1] === "venta" ? -1 : 0;
  return applyPlan(sym, dir, parseOpts(m[3].replace(/(\d),(\d{3})/g, "$1$2")), now);
}
export const HB_AYUDA = [
  "🤖 **Híbrido · háblale normal** (en #agent). Te repito lo que entendí y confirmas con **sí**.",
  "• \"hoy oro en venta\" · \"voy largo en btc\" → tu dirección del día (vale hasta la 1:00 AM)",
  "• \"oro en venta, meta 4120\" → además, cierra todo al llegar a esa meta",
  "• \"oro en venta, zona 4180 a 4195\" → no entra hasta que el precio toque esa zona",
  "• \"no operes oro hoy\" / \"cierra oro\" → sin dirección; cierra lo abierto",
  "• \"cómo va el híbrido\" · \"registro del híbrido\" · \"apaga el híbrido\" · \"enciende el híbrido\"",
].join("\n");
export async function hbStart() { try { await chan(); } catch (e) { HB.err = e.message; log("Híbrido canal:", e.message); } }

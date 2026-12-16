// v4.49 · Hyperliquid (perpetuos on-chain): cada operación trae la wallet del comprador y del vendedor.
// Se usa SOLO para la regla "la misma wallet compra/vende $3M o más en la zona" del Radar (Bitcoin y Solana).
// Binance no sirve para esto: sus operaciones no traen wallet. Aquí se suma, por wallet y por minuto, lo comprado y lo vendido.
import WebSocket from "ws";
import { log } from "./util.js";

export const HL = { url: process.env.HYPER_WS || "wss://api.hyperliquid.xyz/ws", coins: ["BTC", "SOL"], up: false, since: 0, trades: 0, err: "" };
export const HP = { walletUsd: 3e6, mins: 60, keepMin: 90 };
export const acc = new Map();   // "BTC|0xwallet" → [{ m (minuto), buy, sell, pv (precio×usd) }]

// Una operación: users = [comprador, vendedor]. Se anota la compra a uno y la venta al otro.
export function hlTrade(tr, store = acc) {
  const px = +tr.px, usd = px * +tr.sz, u = tr.users, m = Math.floor(+tr.time / 60000);
  if (!(usd > 0) || !Array.isArray(u) || u.length < 2 || !HL.coins.includes(tr.coin)) return;
  for (const [w, k] of [[u[0], "buy"], [u[1], "sell"]]) {
    if (!w) continue;
    const key = tr.coin + "|" + String(w).toLowerCase(); let a = store.get(key); if (!a) store.set(key, a = []);
    let b = a[a.length - 1]; if (!b || b.m !== m) a.push(b = { m, buy: 0, sell: 0, pv: 0 });
    b[k] += usd; b.pv += px * usd;
  }
}
export function hlPrune(now = Date.now(), store = acc) {
  const min = Math.floor(now / 60000) - HP.keepMin;
  for (const [k, a] of store) { while (a.length && a[0].m < min) a.shift(); if (!a.length) store.delete(k); }
}
// La wallet con más compra NETA (compras − ventas) o venta neta, dentro de la zona del nivel, en la última hora. Neto: así no cuentan los creadores de mercado, que compran y venden lo mismo.
export function walletFlow(sym, side, lvPx, zone, now = Date.now(), store = acc) {
  const min = Math.floor(now / 60000) - HP.mins, pre = sym + "|"; let best = null;
  for (const [k, a] of store) {
    if (!k.startsWith(pre)) continue;
    let buy = 0, sell = 0, pv = 0, last = 0;
    for (const b of a) { if (b.m < min) continue; const vw = b.pv / (b.buy + b.sell); if (Math.abs(vw - lvPx) > zone) continue; buy += b.buy; sell += b.sell; pv += b.pv; last = b.m; }
    const net = side === "buy" ? buy - sell : sell - buy;
    if (net >= HP.walletUsd && (!best || net > best.usd)) best = { wallet: k.slice(pre.length), usd: net, gross: side === "buy" ? buy : sell, price: pv / (buy + sell), t: (last + 1) * 60000, side };
  }
  return best;
}
export const hlStatus = (now = Date.now()) => HL.up ? "conectado · " + acc.size + " wallets vistas en los últimos " + HP.keepMin + " min" : "sin conexión" + (HL.err ? " (" + HL.err + ")" : "");

export function hyperStart() {
  let ws = null, wait = 2000, ping = null, lastMsg = 0;
  const retry = (why) => { HL.up = false; HL.err = why || ""; clearInterval(ping); try { ws && ws.terminate(); } catch {} ws = null; setTimeout(open, wait); wait = Math.min(wait * 2, 60000); };
  function open() {
    try { ws = new WebSocket(HL.url, { handshakeTimeout: 15000 }); } catch (e) { return retry(e.message); }
    const me = ws;
    ws.on("open", () => {
      HL.up = true; HL.since = Date.now(); HL.err = ""; wait = 2000; lastMsg = Date.now();
      for (const coin of HL.coins) me.send(JSON.stringify({ method: "subscribe", subscription: { type: "trades", coin } }));
      ping = setInterval(() => { if (Date.now() - lastMsg > 120000) return me.terminate(); try { me.send(JSON.stringify({ method: "ping" })); } catch {} }, 30000);
      log("Hyperliquid conectado (wallets de BTC y SOL)");
    });
    ws.on("message", (raw) => {
      lastMsg = Date.now();
      try { const d = JSON.parse(raw); if (d.channel === "trades" && Array.isArray(d.data)) for (const tr of d.data) { hlTrade(tr); HL.trades++; } } catch {}
    });
    ws.on("error", (e) => { HL.err = e.message; });
    ws.on("close", () => { if (ws === me) retry(HL.err || "cerrado"); });
  }
  open();
  setInterval(() => hlPrune(), 60000);
}

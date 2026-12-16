// Comandos del canal #agent (control remoto desde el celular). Todo lo demás va a TITO.
import { ENV, ORDER, NAMES, VERSION, PUBLIC_URL } from "./config.js";
import { agent, agentFile, isAdmin, idxPost } from "./discord.js";
import { renderChart, extractCharts } from "./chart.js";
import { zonesFor } from "./zonasgraf.js";
import { S, flow, feed, prices } from "./market.js";
import { Z, zonesText, sanitizeZones, parseZoneInput, setZones, applyAiZones, shareLink } from "./zones.js";
import { setPaused, watchText, simStats } from "./alerts.js";
import { diarioText } from "./diario.js";
import { aiAsk } from "./tito.js";
import { tokenCheck } from "./tokencheck.js";
import { resultsText } from "./results.js";
import { estadoText } from "./health.js";
import { vgSummary, vgSecret, vgDelete } from "./vgquant.js";
import { c15Summary } from "./confirm15.js";
import { riskCfg, setRisk } from "./risk.js";
import { DAILY_Q, ZONES_Q } from "./prompts.js";
import { kvGet, kvSet } from "./store.js";
import { usd, px, hhmmss, sideEs, prParts, log } from "./util.js";
import { sentimentText, refreshSentiment } from "./sentiment.js";
import { calText, refreshCal, tvSecret, TV } from "./macro.js";
import { runSession } from "./sesion.js";
import { boardText, radarText, sesPost, SES } from "./sesionny.js";
import { megaSend, MG } from "./mega.js";
import { biasText } from "./bias.js";
import { panoramaText, refreshFund, fundSend, FUND } from "./fundamental.js";
import { runEstudio, EST } from "./estudio.js";
import { lecturaCommand } from "./lectura.js";
import { radarCommand } from "./radarny.js";
import { hbCommand, hbNatural, applyPlan, hbEstado, hbRecord, HB_AYUDA } from "./hibrido.js";
import { walletsText, addWallet, removeWallet, setRule, walletSend, W } from "./wallets.js";

const pending = new Map(); // id de usuario -> {what, run, until}

export function symOf(w) {
  w = (w || "").toLowerCase();
  if (/btc|bitcoin/.test(w)) return "BTC";
  if (/\bsol/.test(w)) return "SOL";
  if (/oro|xau|gold/.test(w)) return "XAU";
  return "";
}

export function quickAnswer(text) {
  const t = (text || "").trim().toLowerCase().replace(/^[/!]/, ""), sy = symOf(t), now = Date.now(), L = [];
  if (/^zona/.test(t)) return zonesText(prices(), sy);
  if (/^precio/.test(t)) {
    ORDER.forEach((k) => { if (!sy || k === sy) L.push((NAMES[k] || k) + ": " + px(S[k].price, k)); });
    return "Precios ahora (Binance futuros)\n" + L.join("\n");
  }
  if (/^flujo/.test(t)) {
    ORDER.forEach((k) => { if (sy && k !== sy) return; const f = flow(k, 300000, now); L.push((NAMES[k] || k) + ": compras " + usd(f.buy) + " · ventas " + usd(f.sell) + " · neto " + usd(f.net)); });
    return "Flujo de los últimos 5 min\n" + L.join("\n");
  }
  if (/^[oó]rden/.test(t)) {
    let b = 0, s2 = 0;
    for (const o of feed) {
      if (now - o.t > 3600000) break;
      if ((sy && o.sym !== sy) || o.usd < 1000000) continue;
      if (o.side === "buy") b += o.usd; else s2 += o.usd;
      if (L.length < 12) L.push(hhmmss(o.t) + " · " + o.sym + " · " + sideEs(o.side) + " · " + usd(o.usd) + " · " + px(o.price, o.sym) + (o.zn ? " · en zona " + o.zn : ""));
    }
    return L.length ? "Órdenes de $1M o más, última hora" + (sy ? " · " + (NAMES[sy] || sy) : "") + "\nCompras " + usd(b) + " · Ventas " + usd(s2) + " · Neto " + usd(b - s2) + "\n\n" + L.join("\n")
      : "Ninguna orden de $1M o más en la última hora" + (sy ? " en " + (NAMES[sy] || sy) : "") + ".";
  }
  if (/^(link|enlace|url|panel|hot ?zone)/.test(t)) {
    return "Panel Hot Zone con las zonas actuales (para mirar desde cualquier equipo):\n<" + shareLink(PUBLIC_URL) + ">" +
      (ENV.serverUrl ? "\nPanel en vivo del servidor (solo lectura): <" + ENV.serverUrl + "/>" : "") + "\nLas alertas salen del servidor en la nube, 24/7.";
  }
  return ayuda();
}

function ayuda() {
  return "Hot Zone " + VERSION + " · Comandos:\n" +
    "**estado** · **zonas** · **precio** · **ordenes** · **flujo** · **link** · **vigilancia** · **resultados** · **diario** · **sentimiento** · **calendario** · **plan ny** · **radar** · **probar sesion**\n" +
    "**vg registro** · **confirmacion registro** (solo consulta) · **vg url**\n" +
    "**pausar alertas** · **reanudar alertas** · **cargar zonas** [JSON o enlace del panel] · **borrar zona** [n] · **actualiza zonas** · **reiniciar**\n" +
    "**check** [dirección del token] · **mapa diario apagar/encender** · **plan ny apagar/encender**\n" +
    "**macro** · **macro apagar/encender** · **probar macro** · **sesgo** · **estudio** [1 2 3 4 5 6 7 8] · **estudio estado** · **wallets** · **wallet agregar** [dirección] [nombre] · **wallet quitar** [nombre] · **wallet regla** [mín] [horas] · **wallet solos on/off** · **probar mega**\n" +
    "**lectura** [oro|btc|sol] [15m|30m|1h|4h] (estructura, confluencias y zonas tipo Copilot) · Híbrido, háblale normal: **hoy oro en venta, meta 4120** · **voy largo en btc** · **no operes oro hoy** · **cómo va el híbrido** · **ayuda del híbrido**\n" +
    "Mercados: btc, sol, oro. Cualquier otra pregunta la contesta TITO con Ai.";
}

const ADMIN_RE = /^(estudio(?! estado)|diagnostico estudio|pausar|reanudar|cargar zonas|borrar zona|reiniciar|mapa diario|macro (apagar|encender|on|off)|plan ny (apagar|encender|on|off)|tv url|vg url|vg borrar|riesgo \S|cuenta \S|wallet (agregar|añadir|quitar|borrar|regla|solos))/;

export async function onAgentMessage(msg) {
  const q = (msg.content || "").trim();
  if (!q) return;
  const ql = q.toLowerCase().replace(/^[/!]/, "");
  const uid = msg.author && msg.author.id;

  // Confirmación con "sí"
  if (/^(s[ií]|confirmo|confirmar)\.?$/.test(ql) && pending.has(uid)) {
    const p = pending.get(uid); pending.delete(uid);
    if (Date.now() > p.until) return agent("Esa confirmación venció. Repite el comando.");
    return p.run();
  }
  if (/^(no|cancelar)\.?$/.test(ql) && pending.has(uid)) { pending.delete(uid); return agent("Cancelado."); }

  if (ADMIN_RE.test(ql) && !isAdmin(msg)) return agent("Ese comando solo lo puede usar el dueño del servidor.");
  // v4.44: Híbrido (hb …). Solo el dueño pone la dirección.
  if (/^hb\b/.test(ql)) return agent(isAdmin(msg) ? hbCommand(ql) : "Solo el dueño del servidor puede dar órdenes al híbrido.");
  // v4.46: Lectura tipo Copilot ("lectura oro", "lectura btc 4h", "lectura").
  const lc = lecturaCommand(ql);
  if (lc) return lc.then((t) => agent(t));
  // v4.47: Radar NY ("radar", "radar oro", "radar nasdaq", "radar apagar").
  const rc = radarCommand(ql, isAdmin(msg));
  if (rc) return rc.then((t) => agent(t));
  // v4.45: Híbrido en lenguaje normal. Estado/registro/ayuda para todos; la dirección solo el dueño y con "sí".
  if (/h[ií]brido/.test(ql)) {
    if (/(apaga|ap[aá]galo|det[eé]n|pausa)/.test(ql)) return agent(isAdmin(msg) ? hbCommand("hb apagar") : "Solo el dueño del servidor puede apagar el híbrido.");
    if (/(enciende|prende|activa|reanuda)/.test(ql)) return agent(isAdmin(msg) ? hbCommand("hb encender") : "Solo el dueño del servidor puede encender el híbrido.");
    if (/(registro|resultado|r[eé]cord)/.test(ql)) return agent(hbRecord());
    if (/(ayuda|c[oó]mo (se )?usa|[oó]rdenes|comandos)/.test(ql)) return agent(HB_AYUDA);
    if (/(c[oó]mo va|estado|status)/.test(ql)) return agent(hbEstado());
  }
  const nat = isAdmin(msg) ? hbNatural(ql) : null;
  if (nat) {
    pending.set(uid, { until: Date.now() + 300000, run: () => agent(applyPlan(nat.sym, nat.dir, nat.opts)) });
    return agent("🤖 Entendí para el híbrido → " + nat.resumen + (nat.dir ? " hasta la 1:00 AM." : ".") + "\n¿Lo pongo? Responde **sí** o **no**.");
  }

  if (/^webhook\b/.test(ql)) return agent("En el servidor los webhooks se guardan en Railway → tu servicio → **Variables** (WEBHOOK_CRYPTO, WEBHOOK_ORO, WEBHOOK_AGENT, WEBHOOK_AICRYPTO). Por seguridad, borra tu mensaje si tenía una URL.");
  if (/^(estado|status)$/.test(ql)) return agent(estadoText());
  if (/^pausar( alertas)?$/.test(ql)) { setPaused(true); return agent("⏸️ Alertas pausadas. No se envía nada a #cryptoman, #oro-índice ni #ai-crypto (el sistema sigue midiendo y guardando). Escribe **reanudar alertas** para volver."); }
  if (/^reanudar( alertas)?$/.test(ql)) { setPaused(false); return agent("▶️ Alertas activas otra vez."); }
  if (/^(sentimiento|miedo|codicia|fear|fear ?(&|and|y) ?greed|fng)\b/.test(ql)) { await refreshSentiment(); return agent(sentimentText()); }
  if (/^plan ny (apagar|apagado|off)$/.test(ql)) { kvSet("sessionOff", true); return agent("Plan de sesión NY automático apagado. Puedes pedirlo con **plan ny**."); }
  if (/^plan ny (encender|prender|on)$/.test(ql)) { kvSet("sessionOff", false); return agent("Plan de sesión NY automático encendido: lunes a viernes, 8:15 AM hora de Nueva York."); }
  if (/^(plan ny|plan de (la )?sesi[oó]n|sesi[oó]n ny|plan nueva york)$/.test(ql)) return runSession(true);
  if (/^(calendario|noticias)\b/.test(ql)) { await refreshCal(); return agent(calText(7)); }
  if (/^vg url$/.test(ql)) return agent("📺 **Webhook de VG QUANT** (no lo compartas)\n" + (ENV.serverUrl || "https://<tu-servidor>") + "/vgq/" + vgSecret() + "\nPégala como Webhook URL en la alerta de VG QUANT en TradingView. Consulta con **vg registro**.");
  if (/^vg (registro|estado)$/.test(ql)) return agent(vgSummary());
  { const m = ql.match(/^(riesgo|cuenta)(?:\s+\$?([\d.,]+))?$/); if (m) {
      if (m[2]) { const v = +m[2].replace(/,/g, ""); if (!(v > 0)) return agent("Número inválido."); setRisk(m[1] === "riesgo" ? "risk" : "account", v); }
      const c = riskCfg(); return agent("💵 Tamaño de posición: riesgo **$" + c.risk + "** por operación · cuenta **$" + c.account + "** (" + (c.risk / c.account * 100).toFixed(1) + " %). Cambia con **riesgo 100** o **cuenta 3000**.\nNo operable si el stop está a menos de 0,3 % o hace falta más de 10x."); } }
  { const m = ql.match(/^vg borrar (\S+)$/); if (m) return agent(vgDelete(m[1]) ? "🗑️ Registro " + m[1] + " borrado de VG QUANT." : "No encontré el registro " + m[1] + "."); }
  if (/^confirmaci[oó]n (registro|estado)$/.test(ql)) return agent(c15Summary());
  if (/^tv url$/.test(ql)) return agent("📺 **Webhook de TradingView para índices** (no lo compartas)\n" + (ENV.serverUrl || "https://<tu-servidor>") + "/tv/" + tvSecret() +
    "\nMensaje de la alerta (5 min, \"Once per bar close\"):\n`{\"s\":\"{{ticker}}\",\"o\":{{open}},\"h\":{{high}},\"l\":{{low}},\"c\":{{close}},\"t\":\"{{time}}\"}`\nRecibidos hasta ahora: " + TV.n);
  if (/^radar$/.test(ql)) return agent(boardText("📡 Radar ahora", Date.now() - 3600000, null));
  if (/^probar sesi[oó]n$/.test(ql)) {
    const res = [];
    await sesPost(boardText("🧪 Prueba de #sesion-ny · así se verá el canal", Date.now() - 3600000, null));
    res.push(SES.lastErr ? "❌ #sesion-ny: " + SES.lastErr : "✅ #sesion-ny: prueba enviada");
    try { await idxPost("🧪 **Prueba de #indices-zonas** · aquí llegarán las zonas de VG QUANT (DJ30, NQ, BTC, SOL y oro)."); res.push("✅ #indices-zonas: prueba enviada"); } catch (e) { res.push("❌ #indices-zonas: " + e.message); }
    return agent(res.join("\n") + "\nSi algún canal dice 403: en Discord → Editar canal → Permisos → agrega al bot con \"Enviar mensajes\".");
  }
  if (/^vigilancia$/.test(ql)) return agent([watchText(["BTC", "SOL"], "Crypto"), watchText(["XAU"], "Oro")].filter(Boolean).join("\n\n") || "Todo tranquilo: ninguna zona a medio camino o más cerca.");
  // v4.0 · wallets de Solana (#wallet-tracking)
  if (/^(sesgo|term[oó]metro|order ?flow)$/.test(ql)) return agent(biasText());
  // v4.5 · análisis fundamental (#macro-fundamental)
  if (/^macro (apagar|off)$/.test(ql)) { kvSet("macroOff", true); return agent("Avisos automáticos de #macro-fundamental apagados. Puedes pedir el panorama con **macro**."); }
  if (/^macro (encender|on)$/.test(ql)) { kvSet("macroOff", false); return agent("Avisos de #macro-fundamental encendidos: panorama los lunes 8:30 AM y aviso corto cuando sale un dato nuevo (inflación, empleo, PCE, PIB)."); }
  if (/^(macro|fundamental|an[aá]lisis fundamental|panorama)$/.test(ql)) { await refreshFund(); return agent(panoramaText()); }
  if (/^probar macro$/.test(ql)) { await refreshFund(); await fundSend(panoramaText()); return agent(FUND.lastErr ? "❌ #macro-fundamental: " + FUND.lastErr + "\nSi dice 403: en Discord → Editar canal → Permisos → agrega al bot con \"Enviar mensajes\"." : "✅ #macro-fundamental: panorama enviado"); }
  // v4.4 · estudio de mercado hacia el pasado (backtest)
  if (/^estudio estado$/.test(ql)) return agent(EST.running ? "🔬 Estudio corriendo · " + EST.fase + " · " + EST.progreso + " · " + Math.round((Date.now() - EST.inicio) / 60000) + " min" : "🔬 Estudio sin correr ahora." + (EST.error ? " Último error: " + EST.error : ""));
  if (/^diagnostico estudio$/.test(ql)) { agent("🔬 Diagnóstico de sesiones (solo lectura) arrancó con BTC. Te aviso al terminar."); import("./estudio.js").then(({ diagFase5 }) => diagFase5(365, "BTC")).then((r) => agent("🔬 Diagnóstico listo\n```json\n" + JSON.stringify(r, null, 1) + "\n```")).catch((e) => agent("⚠️ Diagnóstico falló: " + e.message)); return; }
  { const m = /^estudio(?: ([1-8](?:[ ,]*[1-8])*))?$/.exec(ql); if (m) { const f = m[1] ? [...new Set(m[1].match(/[1-8]/g).map(Number))].sort() : [1, 2, 3]; runEstudio(f, agent); return; } }
  if (/^wallets?$/.test(ql)) return agent(walletsText());
  { const m = /^wallet (?:agregar|añadir) ([1-9A-HJ-NP-Za-km-z]{32,44})(?: (.+))?$/i.exec(q.trim()); if (m) return agent(addWallet(m[1], m[2])); }
  { const m = /^wallet (?:quitar|borrar) (.+)$/i.exec(q.trim()); if (m) return agent(removeWallet(m[1].trim())); }
  { const m = /^wallet regla (\d+)(?: (\d+))?$/.exec(ql); if (m) return agent(setRule(+m[1], m[2] ? +m[2] : null)); }
  { const m = /^wallet solos (on|off|encender|apagar)$/.exec(ql); if (m) return agent(setRule(null, null, /on|encender/.test(m[1]))); }
  if (/^probar (mega|ballenas|wallets?)$/.test(ql)) {
    await megaSend("🧪 Prueba de #mega-ballenas\nAquí llegan órdenes de " + "$15M+ en Bitcoin, $5M+ en Solana y $15M+ en oro (por rangos) y las liquidaciones grandes.", true);
    await walletSend("🧪 Prueba de #wallet-tracking\nAquí llegan los avisos cuando 3 o más wallets seguidas compran la misma moneda.");
    return agent([MG.lastErr ? "❌ #mega-ballenas: " + MG.lastErr : "✅ #mega-ballenas: prueba enviada", W.lastErr && !ENV.heliusKey ? "✅ #wallet-tracking: prueba enviada (falta HELIUS_API_KEY para datos reales)" : W.lastErr ? "❌ #wallet-tracking: " + W.lastErr : "✅ #wallet-tracking: prueba enviada"].join("\n"));
  }
  const gm = /^(?:gr[aá]fica|grafico|gráfico|chart)\s+(\S+)(?:\s+(5m|15m|1h|4h))?$/.exec(ql);
  if (gm) { try { const g = await renderChart({ mercado: gm[1], tf: gm[2] || "1h" }, { zonas: zonesFor(gm[1]) }); return agentFile(g.png, "grafica.png", g.caption); } catch (e) { return agent("⚠️ No pude dibujar la gráfica: " + e.message); } }
  // v4.37: estado de #auto-trade
  if (/^auto-?trade$/.test(ql)) { const { atEstado } = await import("./autotrade.js"); return agent(atEstado()); }
  // v4.36: "trades semana" / "screenshots" → gráficas de las operaciones de la semana en #resultados.
  if (/^(trades( de la)? semana|screenshots?( semana)?|capturas( semana)?)$/.test(ql)) { const { sendWeek } = await import("./semana.js"); agent("📸 Preparando las gráficas de la semana en #resultados…"); const r = await sendWeek(); return agent("✅ Listo: " + r.n + " operaciones de la semana" + (r.sent != null ? " · " + r.sent + " gráficas" : "") + " en #resultados."); }
  // v4.35: "reporte" (o "reporte 12" / "reporte 4:30") manda ya el análisis programado de TITO.
  { const rm = ql.match(/^(?:probar )?reporte(?:\s+(9|12|4))?/); if (rm) { const { SLOTS, sendReport } = await import("./reportes.js"); return sendReport(SLOTS[{ "12": 1, "4": 2 }[rm[1]] || 0]); } }
  if (/^(probar )?buenos d[ií]as$/.test(ql)) { const { sendMorning } = await import("./buenosdias.js"); return sendMorning(); }
  if (/^diario$/.test(ql)) return agent(diarioText(simStats()));
  if (/^resultados/.test(ql)) { const d = +(/(\d+)/.exec(ql) || [])[1] || 30; return agent(resultsText(Math.min(d, 365))); }
  if (/^reiniciar$/.test(ql)) {
    await agent("🔄 Reiniciando el servidor… Railway lo levanta solo en unos segundos. Escribe **estado** en 1 minuto.");
    log("Reinicio pedido desde Discord");
    setTimeout(() => process.exit(1), 1500);
    return;
  }
  if (/^mapa diario (apagar|apagado|off)$/.test(ql)) { kvSet("dailyOff", true); return agent("Mapa diario del servidor apagado."); }
  if (/^mapa diario (encender|prender|on)$/.test(ql)) { kvSet("dailyOff", false); return agent("Mapa diario del servidor encendido: 7:48 AM hora de Puerto Rico."); }

  const cz = /^cargar zonas\s*([\s\S]*)$/i.exec(q);
  if (cz) {
    if (!cz[1].trim()) return agent("Pega el JSON de las zonas después de **cargar zonas** (o un enlace del panel con #z=…). Formato: `[{\"sym\":\"BTC\",\"name\":\"Order block 1H\",\"grade\":\"A++\",\"side\":\"sell\",\"lo\":0,\"hi\":0,\"sl\":0,\"tp1\":0,\"tp2\":0,\"nota\":\"\"}]`");
    let arr;
    try { arr = parseZoneInput(cz[1]); } catch (e) { return agent("❌ No pude leer ese JSON: " + e.message + ". No cambié nada."); }
    const out = sanitizeZones(arr, prices(), 10, true);
    if (!out.length) return agent("❌ Ninguna zona válida (revisa sym BTC/SOL/XAU, lo, hi y que estén a menos de 30% del precio). No cambié nada.");
    setZones(out, "cargadas a mano");
    return agent("✅ " + out.length + " zonas cargadas y guardadas. Las alertas ya usan estas.\n\n" + zonesText(prices()));
  }

  const bz = /^borrar zona\s+(\d+)$/.exec(ql);
  if (bz) {
    const n = +bz[1], z = Z.list[n - 1];
    if (!z) return agent("No existe la zona " + n + ". Escribe **zonas** para ver la lista numerada.");
    pending.set(uid, {
      until: Date.now() + 120000,
      run: () => {
        const i = Z.list.indexOf(z);
        if (i < 0) return agent("Esa zona ya no está.");
        setZones(Z.list.filter((_, k) => k !== i), "zona borrada");
        return agent("🗑️ Zona borrada: " + z.sym + " · " + z.name + " " + px(z.lo, z.sym) + " – " + px(z.hi, z.sym) + ". Quedan " + Z.list.length + ".");
      },
    });
    return agent("¿Borro la zona " + n + ": **" + (NAMES[z.sym] || z.sym) + " · " + z.name + "** " + px(z.lo, z.sym) + " – " + px(z.hi, z.sym) + "? Responde **sí** para confirmar (2 minutos).");
  }

  const cm = /^(check|revisar|verificar|scam)\s+(?:token\s+)?([A-Za-z0-9]{30,64})$/i.exec(q);
  if (cm) {
    await agent("🔎 Revisando el token…");
    try { return agent(await tokenCheck(cm[2])); } catch (e) { return agent("No pude revisar el token: " + e.message); }
  }

  const quick = /^(zonas|precio|flujo|[oó]rdenes|ordenes|link|enlace|url|panel|ayuda|help|comandos)\b/.test(ql) && ql.split(/\s+/).length <= 2;
  if (quick || !ENV.anthropicKey) return agent(quickAnswer(q));

  const upd = /actualiz|zonas nuevas|nuevas zonas|mapa/i.test(q);
  try {
    let t = await aiAsk(upd ? q + "\n" + ZONES_Q : q);
    if (upd) { const r = applyAiZones(t, prices()); t = r.txt + (r.n ? "\n\n✅ Zonas actualizadas en el servidor (" + r.n + "): las alertas ya usan estas." : r.err ? "\n\n⚠️ No pude leer las zonas (" + r.err + ")." : ""); }
    // v4.30: gráficas que TITO pide dibujar ([[GRAFICO]]{…}[[/GRAFICO]]) → imagen en #agent.
    const ex = extractCharts(t);
    await agent(ex.txt);
    for (const sp of ex.specs) {
      try { const g = await renderChart(sp, { zonas: zonesFor(sp.mercado) }); await agentFile(g.png, "tito-grafica.png", g.caption); }
      catch (e) { await agent("⚠️ No pude dibujar la gráfica: " + e.message); }
    }
    return;
  } catch (e) {
    return agent("No pude analizar ahora: " + e.message);
  }
}

export async function runDaily() {
  const key = prParts().date;
  kvSet("lastDaily", key);
  if (!ENV.anthropicKey) return agent("⚠️ El mapa del día no salió: falta ANTHROPIC_API_KEY en Railway.");
  try {
    const t = await aiAsk(DAILY_Q);
    const r = applyAiZones(t, prices());
    // v4.29 (Yasser, menos ruido): el mapa del día ya no se publica; solo actualiza las zonas. El Plan NY de las 8:15 ET es el único mensaje de la mañana.
    if (r.n) log("Mapa del día: " + r.n + " zonas nuevas"); else await agent("⚠️ El mapa del día no pudo actualizar las zonas" + (r.err ? " (" + r.err + ")" : "") + ".");
  } catch (e) {
    await agent("⚠️ El mapa del día falló: " + e.message);
  }
}

export function dailyTick() {
  const pp = prParts();
  if (kvGet("dailyOff", false)) return;
  if (pp.hour === 7 && pp.minute >= 48 && kvGet("lastDaily") !== pp.date) runDaily();
}

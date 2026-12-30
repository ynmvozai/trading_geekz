# CONTINUAR · estado del proyecto Hot Zone 24/7

_Última actualización: 10 oct 2026._ Lee esto primero si eres una sesión nueva de Claude Code.



## v4.48 (16 dic 2026) · Radar en las 3 sesiones + A++ con órdenes
- Yasser (16 dic): #sesion-ny solo se activa cuando el precio llega a una zona (alto/mínimo diario o semanal) en Asia, Londres o Nueva York, en hora de Puerto Rico.
- Sesiones (definidas en hora de NY, mensajes en hora PR; `SESS` en `src/radarny.js`): Asia 8–11 PM ET (dom–jue) · Londres 2–5 AM ET · NY 7:00 AM–12:30 PM ET. En invierno PR = ET + 1 h (Asia 9 PM–12 AM PR, Londres 3–6 AM PR, NY 8 AM–1:30 PM PR). Desde las 8 PM ET el "día anterior" ya es el día que acaba de cerrar.
- #sesion-ny: los resúmenes programados (9:00 AM, apertura, cada hora, cierre) quedan **apagados** (`kv sesQuiet`). `radar resumenes encender|apagar` (dueño) los vuelve a prender. Las alertas "entró a zona" de TITO no cambian. El tablero de las 9:00 del radar se quitó; `radar` en #agent lo da a pedido.
- **A++ con órdenes (solo BTC y SOL):** setup activo (barrido u OB) + orden real de Binance ≥ $5M a favor (compra en mínimo, venta en alto), dentro de la zona del nivel y en la última hora → mensaje "⭐ A++". Se revisa cada minuto. `bigOrders`, `aplusText`.
- **No se pudo: "misma wallet compra ≥ $3M".** Binance no da la identidad de la wallet (las órdenes son anónimas); las wallets de `wallets.js` son de Solana on-chain (swaps de monedas), no del futuro de BTC/SOL. Queda fuera hasta tener una fuente con wallets (p. ej. Hyperliquid o on-chain).

## v4.47 (15 dic 2026) · Radar NY
- Yasser (15 dic, "último try"): que Discord diga si el precio está en un alto/mínimo diario o semanal en la previa y la sesión de NY, y que avise si ahí hay barrido de liquidez, OB, OB con FVG, u OB con la vela siguiente de mucho volumen.
- `src/radarny.js` + `test/radar.test.js` (8 pruebas). Canal **#sesion-ny** (New York Session, el que ya existía; Yasser lo pidió así). Ventana 7:00 AM–12:30 PM ET, lun–vie (`RP.start/end`). Velas de 15 min.
- Niveles: máx./mín. del día hábil anterior y de la semana pasada (fechas de NY). "EN el nivel" = precio a ≤ 2 × banda (0,15 × rango diario medio); "tocó hace N min" si lo visitó en las últimas 2 h.
- Setups (a favor del nivel: mínimo → compra, alto → venta): barrido (mecha pasa el nivel y cierra dentro, últimas 2 h); OB (última vela contraria antes del BOS/CHoCH, reciente ≤ 6 velas, con su extremo en la zona del nivel); OB + FVG sin llenar dentro del impulso; OB + vela siguiente con volumen ≥ 1,5× el promedio de 20 velas y a favor.
- Datos: Binance 15m (oro, BTC, SOL); Nasdaq/Dow con Yahoo 15m (trae volumen) y CNBC de respaldo (sin volumen → no hay componente de volumen en índices con el respaldo).
- Mensajes: tablero a las 9:00 AM ET; "llegó al nivel" una vez por nivel por día; alerta de setup una vez por barrido u OB nuevo. Cada alerta se guarda en `kv radarLog` (últimas 400) para medirla después.
- Comandos en #agent: `radar`, `radar oro|btc|sol|nasdaq|dow`, `radar apagar|encender` (dueño).
- Es información, no señal: barrido de nivel diario/semanal ya se midió (familias S, I, G-1) y no pasó la vara. Falta: medir las alertas guardadas en papel (50+) antes de usarlas para operar.
- `test/hibrido.test.js` "comandos hb" ya fallaba antes de v4.47 (no tiene que ver).

## v4.43 (15 nov 2026) · Ai Crypto con la propuesta pendiente
- Yasser (15 nov): "Arregla lo que puedas con tus recomendaciones". Ai Crypto abre en zonas grado A o A++ (antes solo A++), máximo 1 entrada por zona por día (hora PR), stop mínimo como antes y meta a 1R o más. Sigue siendo práctica, sin ejecutar. `simGradeOk`, `simZoneUsedToday` en `src/alerts.js`.
- El récord anterior (1 de 7) era con la regla vieja; el de la regla nueva empieza hoy.

## v4.42 (14 nov 2026) · mejoras de la auditoría de Discord
- #mega-ballenas: al momento y con mención solo nivel 3 (orden histórica) y liquidaciones masivas; lo demás va a un resumen cada 15 min sin mención (`digestText`, `flushDigest` en `src/mega.js`).
- #sentimiento: el encabezado dice "datos de las HH:MM (hora PR)" y aclara que el mensaje se edita cada 15 min.
- #resultados: el resumen semanal añade el R con comisión (0,1 %) junto al R sin comisión (`netR` en `src/results.js`).
- Discord (a mano): #auto-trade creado; #general, #crypto y #wallet-tracking movidos a la categoría ARCHIVO (no se borran); mensajes fijados en #cryptoman y #diario-de-trades.
- Backtest H-15 (15 min, solo NY): no pasa (2017–21 −0,04R en 404; 2022–26 +0,05R en 517). Código en `backtest/h15.py` (rama backtest-c).

## Contexto rápido
- Dueño: Yasser Nieves (Visionary_GeeKz). Habla español, no es programador, maneja todo desde el iPhone.
- Reglas: data real siempre, nunca operar dinero, secretos solo en variables de entorno, "Ai" (nunca AI/IA), "Visionary_GeeKz".
- Fuente de verdad de la lógica: `../index.html` (panel v2.4, publicado en GitHub Pages). **No tocar `index.html` sin aprobación.**
- El servidor vive en `server/`. Prompts de TITO se copian del HTML con `npm run prompts` (no editarlos a mano).

## Hecho (código)
- [x] Fase 0: lectura del panel, estructura `server/`.
- [x] Fase 1: Binance → órdenes 250 ms → zonas (en SQLite) → Discord, reconexión, aviso de 2 min sin datos, `cargar zonas`.
- [x] Fase 2: bot por gateway (#agent), todos los comandos, TITO con reintentos, mapa diario 7:48 AM.
- [x] Fase 3 (código): `/health`, `/alive`, `/state`, `railway.json`, panel v3.0 de solo lectura en `server/panel/index.html`.
- [x] Fase 4: historial de señales TP1/TP2/SL (48 h), `resultados`, resumen de los domingos.
- [x] Pruebas: `npm test` (lógica) y `node test/e2e.mjs` (punta a punta con Binance/Discord falsos locales) pasan.

## Despliegue (estado 9 oct 2026)
- Código en `main` (index.html sin cambios). Yasser aprobó: pasar a main, plan Hobby de Railway ($5/mes), que Claude haga el despliegue.
- **Bloqueo**: la red del entorno de Claude Code no deja salir a `backboard.railway.com`, `discord.com`, `*.up.railway.app` ni `api.uptimerobot.com`.
  Yasser tiene que permitir esos dominios en el entorno (menú del entorno → Edit → Network access). Si no aplica en esta sesión, abrir una nueva en el mismo entorno.
- Script listo: `RAILWAY_TOKEN=... node server/scripts/railway-deploy.mjs crear` (proyecto, servicio desde GitHub, root /server, config, Ámsterdam, volumen /data, dominio; imprime el enlace de Variables).
  Luego `estado`, `desplegar`, `agent` (lee #agent con el token del bot guardado en Railway, sin imprimirlo), `region asia-southeast1-eqsg3a` si hay 451.
  Los ids (no secretos) quedan en `server/scripts/.railway-ids.json` (ignorado por git).
- Aviso de caída: `.github/workflows/hotzone-monitor.yml` (GitHub Actions cada 5 min → #agent). Necesita variable `HOTZONE_URL` y secreto `WEBHOOK_AGENT` en GitHub.
  Ojo: GitHub apaga los cron de repos sin actividad en 60 días.

## En vivo (9 oct 2026, 7:27 PM PR)
- Railway: proyecto/servicio `trading_geekz`, volumen /data, 6 variables + TZ, dominio `tradinggeekz-production.up.railway.app` (Yasser lo configuró con la extensión de Chrome).
- Prueba real: resumen "Zonas en vigilancia" llegó a #cryptoman y #oro-índice; TITO (bot OracleGeekz) contestó en #agent con precios reales de Binance (BTC 82,579 · SOL 109.18 · XAU 4,196.49) y retraso 71/194/187 ms.
- Problema: las velas REST (fapi.binance.com/klines) llegaron "sin datos" → TITO no pudo calcular zonas. Lo más probable: la región del servicio no quedó en Ámsterdam (Binance bloquea REST desde EE. UU. con 451; el WebSocket sí pasa).
  Arreglo: Settings → Deploy → Regions → EU West (Amsterdam). `estado` ahora muestra la línea "Velas de Binance (REST)" con el error y la región.
- Desde el contenedor de Claude Code no se puede abrir el dominio (red bloqueada), así que la verificación se hace por Discord (`estado`).

## Resuelto (9 oct 2026, noche)
- Región cambiada a EU West (Amsterdam, `europe-west4-drams3a`). `estado`: "Velas de Binance: ok".
- `actualiza zonas`: TITO cargó 8 zonas reales (BTC, SOL, XAU) con SL/TP. Las alertas ya las usan.
- Monitor de caída activo: secreto `WEBHOOK_AGENT` en GitHub y primera corrida manual en verde (6 s).

## Falta (necesita a Yasser o a la nube)
- [ ] Probar con Binance y Discord reales: el contenedor de Claude Code no tiene salida a esos sitios. Se prueba en Railway.
- [ ] Crear el servicio en Railway (región Ámsterdam, volumen `/data`, variables) y verificar: mensaje "Servidor Hot Zone encendido" en #agent, alerta real en #cryptoman/#oro.
- [ ] Cargar zonas (`actualiza zonas` o `cargar zonas`).
- [ ] UptimeRobot vigilando `https://<servidor>/health`.
- [ ] Cerrar la pestaña del panel viejo en la Mac cuando el servidor envíe (evita alertas dobles).
- [ ] Con aprobación de Yasser: reemplazar `index.html` por el panel v3.0 de solo lectura (apuntando a `?api=https://<servidor>`).
- [ ] Decidir con Yasser si se apaga la tarea programada de las 7:48 AM (el servidor ya hace el mapa diario; se apaga en el servidor con `mapa diario apagar`).
- [ ] Canal `#resultados` + variable `WEBHOOK_RESULTADOS` (opcional; sin ella el resumen va a #agent).

## Decisiones tomadas
- SQLite con `node:sqlite` (sin compilación nativa). Requiere Node ≥ 22.13.
- Comandos de control solo para el dueño del servidor de Discord (o `OWNER_IDS`).
- Historial: una señal seguida por zona a la vez (las repetidas se guardan como "repetida"); si SL y TP caen en la misma vela de 1 min tras un corte, cuenta SL. Señales con SL/TP que no cuadran con el precio: "sin niveles", no cuentan.
- `reiniciar` sale con código 1 y Railway lo levanta (reinicio "ALWAYS").


## v3.1 · Sentimiento Fear & Greed (10 oct 2026)
- Nuevo `src/sentiment.js`: crypto (BTC/SOL) de `api.alternative.me/fng` y referencia de acciones EE. UU. (para oro) de CNN `production.dataviz.cnn.io/index/fearandgreed/graphdata`. Se refresca cada 30 min; si falla, "sin dato" (nunca se rellena).
- Aparece en: alertas (campo "Sentimiento · Fear & Greed" con lectura contraria por zona), resumen de vigilancia (línea 🧭 y etiqueta ✅/⚠️/⚪ por zona), `estado`, `/state`, comando `sentimiento` en #agent y contexto de TITO (nota añadida en `tito.js`, sin tocar `prompts.js`).
- Historial: columnas nuevas `fg` y `fg_read` en `alerts` (migración automática). `resultados` separa "Sentimiento a favor / neutral / en contra" para medir si mejora los aciertos en 2–4 semanas. Por ahora solo etiqueta, no filtra.
- Pendiente idea de Yasser: sesgo de temporalidad mayor (4H/diario/semanal) con order flow (CVD, open interest, funding). No implementado aún.

## v3.2 · Plan de sesión NY, calendario e índices (10 oct 2026)
- `src/sesion.js`: plan de la sesión de Nueva York automático L-V 8:15 AM hora de NY (`etParts`, cambia solo con el horario de invierno). TITO usa velas diarias + 4H/1H, índices, calendario y Fear & Greed; responde en secciones `[[RESUMEN]] [[CRYPTO]] [[ORO]] [[INDICES]]` + bloque JSON de zonas (se cargan con `applyAiZones`). Envío: crypto → WEBHOOK_CRYPTO, oro → WEBHOOK_ORO, índices → **WEBHOOK_INDICES** (nueva variable; sin ella va a #agent), resumen → #agent.
- `src/macro.js`: calendario USD (Forex Factory `ff_calendar_thisweek/nextweek.json`, impacto medio/alto) cada 3 h, aviso automático 30 min antes de cada noticia de alto impacto a #cryptoman, #oro-índice, #indices-zonas y #agent; índices YM=F y NQ=F de Yahoo (fallback Stooq diario) cada 15 min. Todo con "sin dato" si falla.
- Comandos: `plan ny` (a pedido), `plan ny apagar/encender` (dueño), `calendario` / `noticias`. `estado` muestra calendario, índices y plan.
- TITO recibe `calendario_usd_7_dias` en el payload y una nota que reemplaza "no tienes calendario".
- Ojo costo: el plan NY (8:15) y el mapa diario (7:48) llaman a Claude cada uno. Si Yasser quiere uno solo: `mapa diario apagar`.
- Fuentes Yahoo/Stooq no se pudieron probar desde el entorno de desarrollo (bloqueadas); verificar con `estado` en Railway.

## v3.3 · Canal #sesion-ny (10 oct 2026)
- Canal creado en Discord: `#sesion-ny` (categoría ALERTAS, id `1558528510354788392`, variable `SESION_CHANNEL_ID`).
- `src/sesionny.js`: activo L-V de 9:00 AM a 5:30 PM hora de PR (ventana fija en PR); open (9:30 AM ET) y cierre (4:00 PM ET) en hora de NY (`etParts` en util.js), así el cambio de horario se ajusta solo.
  Publica: pre-apertura (9:00 PR), OPEN de NY, radar compacto cada hora (10:30–3:30 ET), CIERRE de NY con zonas tocadas, alertas 80%/100% de los 5 mercados y copia de las alertas de órdenes grandes en zona.
  BTC/SOL/Oro: zonas + órdenes grandes reales (dónde quedaron respecto al precio y a la zona). US30/NAS100: solo zonas (sin órdenes en vivo), zonas guardadas en kv `idxZones` desde el plan NY.
- Envío: `WEBHOOK_SESION` si existe; si no, el bot por REST (`DISCORD_BOT_TOKEN` + id del canal). Si el bot no tiene permiso, `estado` lo dice (HTTP 403).
- Comandos: `radar` (en #agent) y `probar sesion` (manda una prueba a #sesion-ny).

## v3.4 · Índices desde TradingView (10 oct 2026)
- En Railway, Yahoo (429) y Stooq (403) bloquean. Solución: alertas de TradingView de Yasser (DJ30 y USTEC, 5 min, "Once per bar close") hacen POST a `/tv/<secreto>` con `{"s":"{{ticker}}","o":{{open}},"h":{{high}},"l":{{low}},"c":{{close}},"t":"{{time}}"}`.
- El secreto se genera solo (kv `tvSecret`); el dueño lo ve con `tv url` en #agent. El servidor guarda velas de 5 min (2 días), arma 1H y diarias (60 días) y llena `IDX.YM` / `IDX.NQ` (fuente "TradingView"). Yahoo/Stooq quedan de respaldo.
- La historia diaria de índices se llena con los días: al principio TITO tendrá poca historia.

## v3.5 · #indices-zonas sin webhook (10 oct 2026)
- `idxPost` (discord.js): usa `WEBHOOK_INDICES` si existe; si no, el bot publica por REST en el canal `INDICES_CHANNEL_ID` (default `1557713241722069072`). Lo mismo que #sesion-ny. Así Yasser no tiene que copiar webhooks.
- `probar sesion` prueba #sesion-ny y #indices-zonas y dice si falta permiso (403).

## v3.6 · TradingView sin secreto (10 oct 2026)
- `POST /tv` acepta solo las IPs oficiales de TradingView (52.89.214.238, 34.212.75.30, 54.218.53.128, 52.32.178.7; se lee la última IP de X-Forwarded-For) y descarta precios que se alejen más de 8% del último. `/tv/<secreto>` sigue funcionando.
- Así las alertas de TradingView se configuran con `https://tradinggeekz-production.up.railway.app/tv` sin manejar secretos. `estado` muestra recibidos/rechazados y la última IP rechazada (por si Railway cambia el encabezado).

## v3.7 · CNBC para índices y #resultados (11 oct 2026)
- Índices: orden de fuentes = TradingView (si llega por /tv) → **CNBC** (`quote.cnbc.com` @DJ.1 / @ND.1, precio en vivo + apertura/máximo/mínimo del día) → Yahoo → Stooq. CNBC y TradingView guardan velas en la misma memoria (`tv5:`, `tvD:` en kv) con `storeIdxBar`.
- Canal `#resultados` creado (id `1558812052053688400`, `RESULTADOS_CHANNEL_ID`); el resumen del domingo 6 PM lo publica el bot ahí.

## v3.8 · Mensajes cortos y amigables (11 oct 2026)
- Pedido de Yasser: notificaciones "people friendly", sin mensajes largos. Piezas comunes en `src/friendly.js` (`dot`, `lado`, `espera`, `quien`, `rango`, `niveles`, `empuje`, `animo`, `animoTag`).
- Orden grande (`buildMessage`): texto plano de 4-6 líneas, sin embed: título (EN LA ZONA / CERCA DE ZONA %), quién empujó y cuánto, zona y hacia dónde se espera, SL/TP, si la orden va a favor o en contra de la zona, ánimo (Fear & Greed). Racha solo si hay 2+.
- Vigilancia por hora: una línea por zona (máx. 6). Alertas 80%/100%: "Bitcoin se acerca / entró a la zona de VENTA" + 3 líneas.
- #sesion-ny: tablero con 2-3 líneas por mercado (precio, zona más cercana, mayor orden y quién gana); radar 1 línea por mercado; títulos cortos ("Abrió / Cerró Nueva York").
- Ai Crypto: "Señal: VENDER Bitcoin a X" + SL/TP; resultado "llegó al TP / tocó SL".
- Plan NY (TITO): prompt pide lenguaje simple, máx. 700 caracteres por sección y cada zona en una línea.
- Próximo: tracking de wallets "whale" (Cielo vs tracker propio, Yasser decide).

## v3.9 · Formato aprobado por Yasser (11 oct 2026)
- Propuesta aprobada: https://claude.ai/artifact/C1CCojfdeWBYENXXoJsZqM. Regla clave: la 1.ª línea de cada alerta va SIN `**` ni `_` (las notificaciones del celular los muestran crudos). "🛑 Stop / 🎯 Meta" en vez de SL/TP, Bitcoin sin decimales y sin ".00" (`pf` en friendly.js), cercanía en palabras (lejos / a medio camino / muy cerca / dentro).
- Orden grande: "🐋 Bitcoin: ballena VENDIÓ $4.83M · 83,119" + "Dentro/Cerca de zona de VENTA → empuja a favor ✅" (o "⚠️ Ojo: empuja en contra…"). Agrupación: misma moneda + lado + zona en 2 min → un solo mensaje y luego "➕ siguen VENDIENDO · +$X en N órdenes más".
- Zona 80/100%: "🔴 Oro entró a zona de VENTA · precio". Resumen de cada hora solo si alguna zona está a ≥50% (`watchText` devuelve "" si no).
- #sesion-ny: tablero de 1 línea por mercado ordenado por cercanía + línea de ballenas; radar solo con mercados ≥50%; cierre con `closeText` (zonas tocadas, cambio desde el open, qué vigilar mañana). Índices se llaman "Dow" y "Nasdaq".
- Noticias: un solo aviso, en #sesion-ny dentro de su horario o en #agent fuera; nombre en español (`newsEs`).
- Ai Crypto: "🤖 Señal Ai: VENDER Bitcoin · precio" / "✅ Señal Ai ganó…" / "❌ Señal Ai tocó el stop…" + "📊 Récord: X de N ganadas".
- #agent: arranque y latido diario con `bootText` (solo lista lo que falla); `estado` sigue dando el detalle.
- #resultados (domingo 6 PM): `weeklyText(7)` amigable; el comando `resultados` mantiene el detalle.
- Plan NY: el prompt prohíbe siglas (BOS, FVG, OB, R) y fija el formato de una línea por zona.
- Pendiente aprobado en idea: alerta 🐳 mega ballena (sin importar zona) + liquidaciones grandes, y tracker propio de wallets de Solana (regla 3 de 10). Falta que Yasser confirme montos y lista de wallets / API key de Helius.

## v4.0 · #mega-ballenas y #wallet-tracking (11 oct 2026)
- Canal **#mega-ballenas** creado (id `1558942738181787748`, `MEGA_CHANNEL_ID`; o `WEBHOOK_MEGA`). Lo publica el bot y menciona al dueño (`OWNER_IDS[0]` o dueño del servidor) para que suene el celular.
- `src/mega.js`: montos por rangos (`MEGA` en config.js) · BTC 15M/40M/100M · SOL 5M/15M/40M · Oro 15M/40M/100M → 🐳 Mega ballena / 🐳🐳 Ballena gigante / 🚨 Orden histórica. Avisa una sola orden o la suma de órdenes del mismo lado en 60 s (solo cuentan órdenes ≥ 1/3 del mínimo de alerta). Avisa aunque el precio esté lejos de las zonas y dice la zona más cercana. No repite el mismo nivel en 5 min.
- Liquidaciones: stream `@forceOrder` de Binance (mismo WebSocket). Suma por lado en 5 min; aviso desde BTC $5M · SOL $2M · Oro $2M (`LIQ`); 🚨 y mención si es 4× o más.
- `src/wallets.js` → **#wallet-tracking** (id `1558158617411190865`, `WALLET_CHANNEL_ID`): wallets de Solana vía Helius. Con `HELIUS_API_KEY` en Railway el servidor crea/actualiza solo su webhook (tipo SWAP, enhanced) hacia `/helius/<secreto>`. Regla por defecto: 3+ wallets compran la misma moneda en 24 h → aviso con link de DexScreener. USD gastado = SOL que salió × precio real de SOL (Binance) o USDC/USDT. Comandos en #agent: `wallets`, `wallet agregar <dir> <nombre>`, `wallet quitar <nombre>`, `wallet regla <mín> <horas>`, `wallet solos on/off`, `probar mega`.
- Pendiente: Yasser crea la API key gratis en helius.dev y la pega en Railway (`HELIUS_API_KEY`); cargar la lista de wallets.

## v4.1 · Wallets sin Helius (11 oct 2026)
- Si no hay `HELIUS_API_KEY`, `pollWallets()` revisa cada 60 s la red pública de Solana (`SOLANA_RPC` o api.mainnet-beta.solana.com): `getSignaturesForAddress` + `getTransaction` (jsonParsed) y saca compras/ventas por cambio de saldos (`parseRpcTx`). La primera vuelta solo marca desde dónde empezar (no reenvía historia).
- Compras sueltas encendidas por defecto (`walletRule().solos = true`): un mensaje agrupado por vuelta "🟢 Cooker compró $X · $1.2K · 4:32 PM · cap $850K". Nombre, liquidez y cap de DexScreener (público, sin clave).
- Con `HELIUS_API_KEY` el webhook manda al instante y el sondeo se apaga solo.
- Pendiente (Yasser, en la Mac mini): clave de Helius en Railway, elegir regla del auditor (A estricta 1,000–5,000%/año x 3 años · B respaldo ≥300%/año), cargar wallets. Después: construir `wallet auditar <dirección>` (PnL por año desde la blockchain).

## v4.3 · Filtros de acierto + termómetro de sesgo (12 oct 2026)
- Diagnóstico con data real (`/senales`, 37 señales 10–12 oct): 5 ganadas / 30 perdidas. 26 entraron en zonas YA rotas (el precio había pasado su stop), 24 con stop a menos de medio ATR 1H, 16 con orden en contra de la zona, 16 "cerca" desde el lado equivocado. Con las 4 reglas solo pasaban 3 (1 ganada).
- a) Zonas rotas (`zones.js`): si el precio pasa el stop (o ±0.3 % del borde sin stop) la zona muere: no alerta, no cuenta, no sale en #sesion-ny; aviso "❌ … se rompió la zona" al canal del mercado. Guardado en kv `zbroken` / `zbrokenLog` (48 h).
- b) "Cerca" solo por el lado correcto: debajo de una zona de venta, encima de una de compra (`nearZone`).
- c) Solo cuenta como señal si la orden empuja a favor de la zona; si no, el aviso sale con "Solo informativa".
- d) Stop mínimo = 0.5 × ATR 14 de 1H (Binance, en vivo). Respaldo sin dato: BTC 0.15 %, SOL 0.35 %, oro 0.10 %. Estado "stop muy cerca" en `recordAlert`; Ai Crypto tampoco abre.
- e) `src/bias.js` termómetro −4…+4 cada 15 min: estructura 1H (rompe máx./mín. de 24 h), tendencia 4H (media 20 vs 50), neto de ballenas 4 h (> 2× mínimo), zonas rotas 12 h. ≥ +2 COMPRADORES, ≤ −2 VENDEDORES. Al cambiar avisa en el canal del mercado, #sesion-ny y #agent. Señales contra el sesgo no cuentan. Comando `sesgo`. TITO lo recibe en `sesgo_order_flow` y no usa zonas ROTA.
- Oro: mínimo de alerta $3M → $1.5M (la mayor orden vista fue $1.89M) y mega ballena $5M/$15M/$40M.
- Tarea de la nube "Trading zones check — daily AM" (7:48) APAGADA el 12 oct (duplicaba el mapa del servidor).

## v4.4 · Estudio de mercado hacia el pasado (12 oct 2026)
- `src/estudio.js`, corre en Railway (desde aquí no se llega a Binance). Arrancó solo 90 s después del despliegue (kv `estudioV44`); se repite con `estudio`, `estudio 1`, `estudio 2 3`; avance con `estudio estado`. Resultados en kv `estudio1/2/3` y en `GET /estudio` (solo lectura).
- Fase 1 · ballenas: aggTrades diarios de data.binance.vision (zip leído en streaming, ráfagas de 250 ms iguales a las del vivo), 1 día por semana × 12 meses, BTC/SOL/oro. Mide acierto y movimiento promedio a 15 min / 1 h / 4 h por tamaño (⅓–1×, 1–2×, 2–5×, 5×+ del mínimo), por tendencia 4H y por sesión NY; rangos absolutos 15M/40M/100M. Recomienda mínimo = escalón más chico con ≥ 55 % a 1 h y 30+ casos.
- Fase 2 · zonas + reglas: order blocks (última vela contraria + impulso que rompe el extremo de 10 velas) y FVG en 1H/4H con código; simulación con velas de 1 minuto, comisión 0.1 % ida y vuelta. Rejilla: TF 1H/4H × stop 0.25/0.5/1 ATR más allá del borde × meta 1/1.5/2/3R × toque/rechazo (cierre 15 min fuera) × con/sin tendencia 4H. Afina con los primeros 8 meses y valida con los últimos 4; por mercado reporta la mejor regla, la mejor con ≥ 68 % de acierto, desglose por lado, grado, tipo, sesión y Fear & Greed.
- Fase 3 · TITO a ciegas: 10 fechas por mercado (BTC, SOL), cada 9 días, solo velas hasta las 8:15 AM NY; se simulan sus zonas 24 h con su propio SL/TP1 y se marca cuáles cumplen el stop mínimo de la v4.3.
- Límites: sin historial de liquidaciones (Binance no lo publica); el oro tiene poca historia; Dow/Nasdaq quedan fuera (sin fuente horaria accesible desde Railway).

## v4.5 · Canal #macro-fundamental y menos ruido en #agent (12 oct 2026)
- Canal nuevo #macro-fundamental (categoría 🚨 ALERTAS, id 1559305676306518107; se publica con el bot, o `WEBHOOK_MACRO` si existe; `MACRO_CHANNEL_ID` para cambiarlo).
- `src/fundamental.js`: data real de FRED (CSV público, sin clave): inflación general/subyacente/PCE, desempleo, empleos, solicitudes, regla de Sahm, PIB, tasa de la Fed, bonos 2a/10a, curva 10a−2a, dólar, VIX, balance de la Fed, M2, S&P 500 y Nasdaq; velas diarias de Binance para Bitcoin y oro.
- Régimen = crecimiento (riesgo de recesión bajo/medio/alto) × tendencia de la inflación subyacente (ritmo de 3 meses vs anual): Goldilocks, Reflación, Estanflación, Desaceleración. Régimen de cada mercado: tendencia alcista, bajista, consolidación (rango de 20 días < 70 % de lo normal y cerca de su media de 50) o mixto.
- Publica: panorama los lunes 8:30 AM PR y "🆕 Dato nuevo" cuando FRED trae un CPI, desempleo, PCE o PIB nuevo (revisa 9, 11 y 15 h L-V). Comandos: `macro`, `probar macro`, `macro apagar/encender`. TITO recibe `macro_fundamental` en su panel para contestar sobre inflación, recesión, Fed o consolidación.
- Menos ruido: el cambio de sesgo necesita 2 lecturas seguidas (30 min) y ya no se publica en #agent (solo en el canal del mercado y en #sesion-ny en horario NY). `sesgo` muestra el cambio pendiente.

## v4.6 · Fase 1 corregida (12 oct 2026)
- La Fase 1 tomaba 1 día cada 7 desde un sábado: los 53 días fueron sábados (sin sesión NY y solo fin de semana). Ahora toma 1 día cada 6 (rota por todos los días de la semana, ~61 días) y guarda `dias_por_semana`. Se repite sola una vez tras el despliegue (kv `estudioV46`).
- Resultados v4.4 que siguen válidos: Fase 2 (velas de 1 minuto de todo el año) y Fase 3 (fechas cada 9 días).

## v4.7 · Estudio sin mirar al futuro + oro a $3M (12 oct 2026)
- Error corregido en `detectZones`: las zonas se activaban al ABRIR la vela que las confirma (FVG: vela i+1; OB: vela i+3). En la simulación eso permitía entrar en el extremo de esa misma vela. Ahora `t0` = cierre de esa vela. Los resultados de la Fase 2 de la v4.4 (FVG 79–85 %) quedan inválidos; la Fase 2 se repite sola una vez (kv `estudioV47`). Prueba unitaria nueva.
- Aprobado por Yasser (rec. 8, con data de la Fase 1 corregida): mínimo del oro $1.5M → $3M; #mega-ballenas agrega "Tamaño, no dirección" en cada aviso de orden.
- Pendiente de la Fase 2 corregida: motor de zonas en vivo para #ai-crypto, solo zonas que cumplan la regla, meta 1R, stop por ATR, filtro de tendencia, oro fuera de NY, ajuste del prompt de TITO.

## v4.8 · Fase 3 sin mirar al futuro (12 oct 2026)
- Fase 2 corregida (v4.7): sin la entrada imposible, NINGUNA combinación llega a 68 % en entrenamiento y todas pierden en validación (mejores: BTC −0.42R, SOL −0.16R, oro −0.19R por operación). Las metas de 3R aciertan 5–16 %: el precio tiende a atravesar las zonas mecánicas. El motor de zonas (rec. 1–6) NO se despliega; su código queda guardado fuera del repo para cuando haya una regla con ventaja real.
- Fase 3: a TITO se le pasaban la vela de 1H, la de 4H y la diaria todavía abiertas (con hasta ~12 h de futuro). Ahora solo velas cerradas antes de las 8:15 AM NY, y se descuenta la comisión. Se repite sola una vez (kv `estudioV48`).

## v4.9 · Fase 4 (ruptura de zona), Ai Crypto en pausa y nombres (12 oct 2026)
- Fase 4: prueba la RUPTURA de las zonas (cierre de vela más allá del borde lejano, stop del otro lado de la zona, meta 1–3R, 3 días máx., comisión), afinado 8 meses / validación 4. Aprueba solo si el R promedio es positivo en ambos periodos (50+ y 30+ operaciones). Corre sola una vez (kv `estudioV49`); también `estudio 4`.
- Ai Crypto (#ai-crypto) no abre señales nuevas: el estudio corregido no encontró ventaja (llevaba 0 % y −5R). Las abiertas se siguen cerrando.
- Nombres: solo #agent publica como "TITO 👾🤖" (`BOT_NAME`); los demás webhooks conservan su nombre propio. Apodo del bot en el servidor de vuelta a "TITO".

## v4.10 · TITO a ciegas ampliado y nueva vara (12 oct 2026)
- Aprobado por Yasser: la Fase 3 pasa a 60 mañanas por mercado (Bitcoin y Solana), una cada 6 días (~12 meses, ~120 consultas a Anthropic). Corre sola una vez tras el despliegue (kv `estudioV410`).
- Vara para aprobar cualquier regla o agente (aprobada por Yasser): R promedio POSITIVO en los 4 meses de validación con 50+ operaciones, comisión incluida. El % de acierto se reporta, pero ya no es el criterio.

## v4.11 · Fase 5: sesiones NY con órdenes grandes (12 oct 2026)
- Regla definida con Yasser ANTES de ver resultados (ver comentario en `src/estudio.js`, Fase 5). No se ajusta después de ver la data.
- Ventanas NY: apertura (estudio previo 8:00–9:30, disparo 9:30–10:30) y cierre (14:00–15:00, 15:00–16:00), hora de NY, L–V.
- Disparo: toque de zona 1H/4H → FVG de 5 min con BOS (swing más reciente) 5–15 min después → confirmación que supera la vela anterior con más volumen. Stop en el borde lejano o el extremo barrido; meta 2R (también 1R y 3R); máx. 4 h; comisión incluida.
- Regla completa = + órdenes grandes (ráfagas de 250 ms ≥ percentil 99 de 30 días) netas a favor dentro de la zona en la acumulación. También se mide delta y A++ (precio dentro o a ≤ 0.5 % de zona 1D/4H al inicio del estudio previo).
- Solo Bitcoin en esta corrida (datos de Binance). Índices y oro esperan fuente de datos. Position trading: pendientes días máximos, meta y mínimo de operaciones.
- Corre sola una vez tras el despliegue (kv `estudioV411`); comando `estudio 5` para repetir.

## v4.12–v4.13 · Diagnóstico y validación independiente (12 oct 2026)
- v4.12: comando `diagnostico estudio` (solo lectura). En 12 meses de BTC: toque 378 de 520 ventanas, FVG+BOS ~2 por semana, el volumen quita ~25 % de las confirmaciones; la caída a 28 señales viene de exigir todo en el mismo candidato.
- v4.13: Fase 6, regla candidata CONGELADA con Yasser antes de correr: toque de zona 1H/4H → FVG 5m que empieza después del toque → BOS; entrada al cierre del FVG; stop en el extremo de la vela del toque; 2R (1R/3R reportados); máx. 4 h; costes 0.14 %; una operación por ventana; zona consumida tras su operación. Confirmación con volumen solo como filtro aparte.
- Datos no usados antes para esta regla: SOL últimos 12 meses y BTC de hace 13 a 24 meses. Vara: combinado 50+ operaciones con R promedio > 0, cada mercado mostrado aparte. Corre sola una vez (kv `estudioV413`).

## v4.14 · Seguimiento de VG QUANT (DJ30 y NQ) (13 oct 2026)
- Ruta nueva `POST /vgq/<secreto>` (el secreto sale con `vg url` en #agent). Acepta el texto del mensaje de Discord de VG QUANT o un JSON {sym, tf, dir, lo, hi, prob, session, price}.
- Registro silencioso en kv `vgq` (máx. 300): nada se publica solo en ningún canal. Se consulta con `vg registro` en #agent.
- Regla de resultado FIJA (escrita antes de ver datos): oferta acierta si el precio baja 1 ancho de zona bajo el borde inferior, falla si cierra sobre el borde superior; demanda es el espejo; sin resolver a las 24 h. Precio: feed de TradingView de DJ30/NQ, revisado cada minuto.
- Solo mide: no opera ni cambia alertas existentes. Es medición, no señal validada.
- Regla de #agent (Yasser): es para consultar, no para avisos continuos.

## v4.15 · Confirmación de 15 min tras el toque · BTC, SOL y oro (13 oct 2026)
- `src/confirm15.js`. Regla FIJA aprobada por Yasser antes de ver datos (comentario al inicio del archivo): toque de zona viva → velas 5m k+1..k+3: FVG a favor, BOS al cierre de k+2 (swing de `fiveMin`), volumen de k+3 > promedio de las 12 velas previas, órdenes grandes (≥ ⅓ del mínimo de alerta) netas a favor dentro de la zona (±0,1 %). Confirmada = las 4.
- Velas de 5m con volumen en USD desde Binance (klines); órdenes del feed de ráfagas en vivo.
- Resultado para TODOS los toques (confirmados o no, para comparar): 1 ancho de zona a favor = acierta; cruzar el borde lejano = falla; 24 h = sin resolver.
- Registro silencioso en kv `c15` (máx. 500). Un toque por zona cada 60 min. Nada se publica; se consulta con `confirmacion registro` en #agent.
- DJ30/NQ: solo VG QUANT (v4.14), sin volumen ni órdenes (decisión de Yasser).

## v4.16 · Un canal por señal (13 oct 2026)
- Decisión de Yasser: cada señal en su canal; #agent solo responde cuando él pregunta y recopila todo para decidir. Las alertas de órdenes de BTC/SOL/oro en #cryptoman y #oro-índice NO se tocan.
- VG QUANT: TradingView permite un solo webhook por alerta; ahora la alerta va al servidor (`/vgq/<secreto>`), que la reenvía TAL CUAL a #indices-zonas (+ línea de seguimiento) y publica el resultado en #resultados. Si no entiende el mensaje, igual lo reenvía. JSON con `"test":true` = prueba sin registrar ni publicar.
- Confirmación 15 min: las CONFIRMADAS se publican en #cryptoman (BTC/SOL) u #oro-índice (oro) y su resultado en #resultados. Las no confirmadas solo se registran. Respeta "pausar alertas".
- Pendiente (Yasser): canal de sentimiento no existe todavía; faltan otras cosas que él recordará.

## v4.17 · Borrar un registro de VG QUANT (13 oct 2026)
- Una prueba enviada antes de que v4.16 terminara de desplegar entró como alerta real (id `mv6og178vyo`). Comando nuevo (solo dueño) `vg borrar <id>` en #agent; `vg registro` ahora muestra el id. Lección: probar la ruta solo después de confirmar la versión en /alive.

## v4.18 · Canal #sentimiento: lista por par (13 oct 2026)
- Pedido de Yasser: un solo canal con el sentimiento de cada par en una lista. Canal creado en ALERTAS (id 1559553092368998470, `SENTIMIENTO_CHANNEL_ID`).
- `src/sentcanal.js`: un mensaje vivo por día que el bot edita cada 15 min (día nuevo = mensaje nuevo). BTC/SOL/oro: % cuentas en largo y traders grandes L/C (Binance 1h) + funding + Fear & Greed que aplica. Dow/Nasdaq: solo F&G de CNN (no hay dato gratis por par; se dice).
- Lectura contraria de la multitud: ≥65 % largos (o ≥60 % con funding ≥0,03 %) = cargada en largos; ≤35 % (o ≤40 % con funding ≤−0,01 %) = cargada en cortos. Contexto, no entrada.

## v4.19 · Tamaño de posición en las alertas (13 oct 2026)
- Decisión de Yasser: riesgo fijo $100 por operación, cuenta $3,000. Comandos `riesgo` / `riesgo 100` / `cuenta 3000` en #agent (cambiar = solo dueño). Guardado en kv `riskCfg`.
- `src/risk.js`: entrada = borde de la zona (venta: inferior; compra: superior), o el cierre confirmado en la confirmación de 15 min. Cantidad = riesgo ÷ distancia al stop; tamaño, apalancamiento, comisión 0,1 % ida y vuelta y pérdida real si toca el stop.
- Candado: stop < 0,3 % o > 10x → "No operable con $100". Se muestra en alertas de ballena a favor de la zona, avisos de zona (#cryptoman, #oro-índice, #sesion-ny) y confirmaciones de 15 min. Índices: sin tamaño (depende del bróker).

## v4.20 · Fase 7: cuánto entra el precio en la zona antes de reaccionar (13 oct 2026)
- Pedido de Yasser: olvidar el stop de cada zona y medir el margen necesario. Regla de medición fija en `src/estudio.js` (Fase 7): zonas 1H/4H, primer toque por zona, entrada en el borde, reacción = se aleja a favor max(1 ancho, 0,5 ATR 1H) en 48 h; penetración antes de reaccionar en %, $, anchos, ATR y más allá del borde lejano; prueba de stops borde lejano + 0/0,1/0,2/0,3/0,5/1 %.
- BTC, SOL y oro, 12 meses de velas de 1 min de Binance. Corre sola una vez (kv `estudioV420`); repetir con `estudio 7`. Índices: sin historial de 1 min (CNBC), fuera de esta fase.
- Es medición: el stop nuevo se define con Yasser después de ver los números.

## v4.21 · Stop medido en las alertas y Fase 8 (metas) (13 oct 2026)
- Fase 7 (12 meses, 1.5–1.8 mil toques por mercado): ~50 % de los toques que reaccionan pasan antes el borde lejano. Margen para no salir en ~80 % de las reacciones: BTC +0,5 %, SOL +1,0 %, oro +0,3 % más allá del borde lejano.
- Aprobado por Yasser: el tamaño de posición y la línea de stop de las alertas (cripto y oro) usan ese stop medido en lugar del stop de la zona (`src/risk.js`, `nivelesMedidos`). Muestra R:R a la meta 1 con comisión. El seguimiento de señales (results.js) todavía usa el stop de la zona.
- Fase 8 (`estudio 8`, se lanza a mano): entrada en el borde, stop medido, metas 1/1,5/2/3R, 48 h, comisión 0,1 %; mejor meta en los primeros 8 meses, juzgada en los últimos 4. Vara: R > 0 con 50+ operaciones en validación.

## v4.22 · Zonas como información y base de VG QUANT (13 oct 2026)
- Fase 8 (12 meses; oro 10): entrada en el borde + stop medido + metas 1/1,5/2/3R → todas negativas en afinado y validación (BTC −0,10 a −0,13R, SOL −0,06 a −0,14R, oro −0,18 a −0,22R). Ninguna zona tiene ventaja por sí sola.
- Decisión de Yasser (recomendaciones): (1) las alertas de zona y de ballena salen como "ℹ️ INFO" con pie "Información, no señal de entrada"; (2) medir VG QUANT cuando haya 50+ resueltas; (3) medir sus propias operaciones (#diario-de-trades está vacío: falta la fuente).
- VG QUANT: se guarda la base = futuro (CNBC) − precio de la alerta al llegar; el seguimiento compara con futuro − base. Sin precio en la alerta o sin feed fresco → "sin base".

## v4.23 · Reparto de canales según Yasser (13 oct 2026)
- #cryptoman: vacío (reservado para sus ganancias/pérdidas personales). Ya no recibe nada del servidor.
- #oro-índice: solo órdenes en vivo de oro (alertas de ballena/zona de XAU) con las reglas.
- #indices-zonas: zonas de VG QUANT (DJ30, NQ/USTEC, BTC, SOL y oro) reenviadas desde TradingView (/vgq/<secreto>). Para BTC/SOL/oro hay que crear la alerta de VG QUANT en esos gráficos con el mismo webhook.
- #sesion-ny: todas sus reglas (alertas de BTC/SOL/oro, confirmaciones de 15 min, cambios de sesgo, plan diario 8:15 ET, avisos de zona de los 5 mercados), solo lunes–viernes 9:00–17:30 hora PR (`inWindow`). Fuera de horario BTC/SOL no se publican (se registran igual).
- #resultados: resultados medidos (VG QUANT, confirmaciones 15 min); a futuro: contexto para un agente automático.
- #mega-ballenas: solo BTC y SOL (`MEGA_SYMS`). #macro-fundamental y #sentimiento sin cambios.

## v4.24 · Diario automático y #agent en silencio (13 oct 2026)
- `src/diario.js`: #diario-de-trades (canal 1557713305542590565). Yasser escribe una línea (`compra btc 83200 sl 82500 tp 84500 plan si nota ...`); el servidor sigue el precio (Binance; Dow/Nasdaq con futuros CNBC ajustados por base) y cierra solo en stop o meta. Mide R con el stop inicial, comisión 0,1 % en cripto/oro, $ con riesgo de `riskCfg`, % de la cuenta. Guarda contexto (zona a favor, sesión NY), plan seguido sí/no y nota.
- Comandos en #diario-de-trades: `cerrar 3 83900`, `stop 3 83000`, `plan 3 si`, `abiertas`, `diario`, `borrar 3`, `ayuda`. En #agent: `diario`. Solo el dueño anota.
- Regla suya (diario GFF 100K, oct 2024: "DEBO VOLVER A 2 SOLO TRADES"): aviso al pasar de 2 operaciones en el día. En ese diario: días con plan seguido +7,7 % (11 de 12 en positivo); días sin plan −2,8 %.
- Las señales de Ai Crypto (en pausa) salen al final de `diario` para comparar. Cuando una regla pase la vara, Ai Crypto anotará sus operaciones con el mismo formato.
- #agent: ya no publica "Sistema encendido" ni "Buenos días" (van al log). Mapa del día 7:48 AM → #sesion-ny. Aviso de noticias fuera de sesión → #macro-fundamental. En #agent solo quedan respuestas y avisos de fallo.

## v4.25 · Alertas de precio en el webhook de VG QUANT (13 oct 2026)
- La alerta de precio "DJ30 Crossing 51,998.29" de Yasser también apunta a /vgq. Él la quiere (ahí ve ventas), así que no se toca: el servidor ignora en silencio los mensajes "Crossing / Greater Than / Less Than" en vez de reenviarlos a #indices-zonas como ilegibles.

## v4.26 · VG QUANT: leer el formato {"content": …} (19 oct 2026)
- Revisión de canales: desde el 14 oct las alertas de VG QUANT llegan como JSON de webhook de Discord (`{"content":"🚨 VG QUANT · BTCUSDT.P 240 · …"}`). `parseVg` no lo leía → ninguna zona se registró ni se midió (12 alertas perdidas del 14 al 19 oct) y #indices-zonas mostraba el JSON crudo.
- Ahora se lee el texto de `content` y se reenvía el texto limpio.

## v4.27 · Menos ruido + Ai Crypto encendido (19 oct 2026)
Revisión de canales (lunes 19 oct): #sesion-ny 126 mensajes en 8 h (54 ballenas, 27 "siguen…", 22 "cerca de zona"); #mega-ballenas 42 en 15 h. Aprobado por Yasser ("tremendas sugerencias, comienza"):
- #sesion-ny: solo (1) precio ENTRA a una zona, una vez por zona por día; (2) confirmación 15 min; (3) resumen de cada hora (:30 ET, 10:30–3:30) con zonas calientes, ballenas de la hora por mercado (si ≥ $10M) y cambios de sesgo; no sale si no hay nada. Más apertura, cierre, plan NY (ahora UN mensaje) y zona rota. Sin tablero de pre-apertura.
- Ballenas de BTC/SOL ya no salen una por una (siguen registrándose y midiéndose). Oro sigue en #oro-índice.
- #mega-ballenas: solo nivel 2+ (BTC ≥ $40M, SOL ≥ $15M) y liquidaciones grandes.
- #macro-fundamental: noticias de la misma hora en un solo mensaje.
- Resumen semanal: "R promedio por señal" (antes salía la suma y parecía por señal).
- VG QUANT: misma zona una vez cada 24 h; el resultado sale como RESPUESTA al aviso en #indices-zonas (bot, message_reference), con récord y cuántas faltan para 50. Respaldo: #resultados.
- Ai Crypto encendido otra vez (Yasser): orden en zona A++ a favor y no contra el sesgo → señal de práctica en #ai-crypto, con stop medido (Fase 7) y comisión en el resultado.
- #agent: un solo mensaje automático por día: al abrir NY (9:30 ET) tablero + resumen del plan.

## v4.28 · Mensajes de TITO en #agent (19 oct 2026)
- Pedido de Yasser: #agent publica solo 3 mensajes automáticos por día (L-V): (1) 8:30 AM PR "Buenos días" (`src/buenosdias.js`: línea positiva + alpha del día con datos reales + consejo de valor; comando `buenos dias` para probar; `morningOff` en kv lo apaga); (2) 9:30 ET apertura de NY (tablero + resumen del plan); (3) 3:50 PM ET "NY cierra en 10 min · así va el día".
- Vuelve el tablero de pre-apertura de las 9:00 AM en #sesion-ny (a Yasser le gusta).
- Canales sin uso (#wallet-tracking, #crypto, #general) se quedan: Yasser piensa abrir el grupo a otras personas en el futuro.

## v4.29 · Mapa del día en silencio (20 oct 2026)
- Yasser: "sigue enviando muchos mensajes en NY". La mañana tenía 2 mensajes largos con las mismas zonas: Mapa del día (7:48 AM) y Plan NY (8:15 ET). El mapa sigue actualizando las zonas pero ya no se publica; si falla, avisa en #agent.
- El correo de Railway "Deploy Crashed" no corresponde al despliegue activo: v4.28 llevaba 10 h encendido sin reinicios y el historial no muestra despliegues fallidos.

## v4.30 · TITO ve el Dow/Nasdaq en vivo y manda la gráfica (22 oct 2026)
- Problema: TITO contestaba "no tengo precio en vivo del Dow" porque en el chat solo recibía el mapa de índices del 7 oct. Ahora cada pregunta trae [INDICES]: futuros YM/NQ en vivo (CNBC, refresco al preguntar) + velas reales 15m y 1h (Yahoo YM=F / NQ=F) + zonas de hoy del Plan NY. El mapa del 7 oct queda como "viejo".
- `src/chart.js`: gráfica de velas en PNG sin dependencias (letra 5x7 propia). TITO añade `[[GRAFICO]]{mercado, tf, lado, entrada, stop, meta, zona}[[/GRAFICO]]` al final cuando propone una entrada; el servidor lo quita del texto, dibuja con las mismas velas y la manda como imagen a #agent (`agentFile`, multipart por webhook). Máx. 2 por respuesta.
- Comando directo en #agent: `grafica btc 1h` (btc, sol, oro, dow/us30, nasdaq/nas100; 5m/15m/1h/4h).
- Prueba sin Discord: GET /grafico/<secreto de VG QUANT>?m=US30&tf=15m&lado=compra&entrada=…&stop=…&meta=…&zona=lo,hi → PNG.
- La instrucción de la gráfica va en el contexto de cada pregunta, no en el prompt de Yasser (no se tocó).

## v4.31 · Gráfica con estilo TradingView (22 oct 2026)
- Yasser quiere que la imagen "se vea como TradingView". Una alerta/webhook de TradingView no puede mandar imágenes ni capturas, y una captura de su pantalla exigiría su computadora encendida; por eso se imita el estilo: tema oscuro de TV, encabezado OHLC, marca de agua (US30, 15M), eje de precio con etiquetas de color, eje de tiempo en hora PR y la herramienta de posición larga/corta (caja verde de meta, roja de stop, R:R).
- Railway: incidente de seguridad del 21 oct; los despliegues de cuentas Hobby estaban pausados → v4.30/v4.31 quedan en cola hasta que se reactiven.

## v4.32 · Zonas en la gráfica + pares de Yasser (22 oct 2026)
- Yasser confirmó que las velas de YM=F (Yahoo) coinciden con su gráfica. Pidió que se vean las zonas: la gráfica dibuja las zonas que el servidor vigila para ese mercado (`src/zonasgraf.js`): mapa/Plan NY (cripto, oro, Dow, Nasdaq) y VG QUANT de las últimas 48 h, corridas por la base del futuro.
- Lista activa de TradingView "Pares de Yasser": TVC:DXY, GBEBROKERS:DJ30, GBEBROKERS:USTEC, COINBASE:SOLUSD, COINBASE:BTCUSD, COINBASE:ETHUSD, GBEBROKERS:XAUUSD, VANTAGE:DJ30. TITO ahora recibe también ETH (Binance ETHUSDT, en lugar de QQQUSDT) y el DXY (Yahoo DX-Y.NYB, 1h); la gráfica acepta ETH y DXY.

## v4.33–v4.35 (22 oct 2026)
- v4.33: velas de YM/NQ/DXY desde CNBC ts-api 5D (5 min, agrupadas a 15m/1h/4h); Yahoo de respaldo (no responde desde Railway).
- v4.34: velas de índices a TITO en hora PR (antes UTC); etiqueta de entrada no pisa el eje; sin velas planas.
- v4.35: reportes.js — análisis de TITO + gráfica en #agent L-V 9:30, 12:00 y 4:30 PM PR (kv rep930/rep1200/rep1630; apagar con kv reportesOff). Ya no van a #agent el tablero del open ni el aviso pre-cierre. Alerta de zona (entrada) también a #agent con gráfica 15m. Comando "reporte [9|12|4]".

## v4.36–v4.37 (25–26 oct 2026)
- v4.36: semana.js — gráficas de los trades de la semana en #resultados (comando "trades semana", viernes 5:15 PM PR, GET /semana/<vgSecret>).
- v4.37: autotrade.js — #auto-trade (lo crea el bot si no existe): prueba en papel con reglas CONGELADAS del backtest del 26 oct (sesgo 4H EMA20/50, FVG 1H, entrada 5 min al romper la vela anterior tras tocar la zona, stop extremo ±0,05 %, riesgo 0,15–1,2 %, meta 1:2, 24 h, solo NY 9:30–16:00 ET, BTC/SOL/oro). Backtest feb–oct NY bruto: +0,22R/+0,19R (train/val) a 1:2; con comisión 0,1 % negativo; maker 0,04 % +0,13/+0,08. Pendiente: Dow/Nasdaq con datos 5 min de Dukascopy.
- 26 oct: v4.37 no se instalaba por incidentes de builds en Railway; los commits vacíos no disparan build (Railway solo construye si cambia server/).

## v4.38 (2 nov 2026)
- Horarios atados a Nueva York (horario de invierno): NY abre 10:30 AM PR; reportes de TITO, ventana de #sesion-ny y gráficas del viernes siguen a NY.

## v4.39 · Historial de zonas y filtro de meta corta (12 nov 2026)
- **Historial de zonas** (`zone_log` en SQLite): cada zona que se marca (TITO "Ai", "cargadas a mano", "índices") se guarda con hora, niveles y precio de ese momento; cada zona rota también (`ev = "rota"`). No manda nada a Discord.
  Sirve para medir estrategias con las zonas REALES del agente (antes los backtests usaban un sustituto). Lectura: `GET /zonas-historial/<vgSecret>` (JSON; `?csv=1`, `?dias=N`). `/health` → `zonas_guardadas`; `estado` → "historial: N guardadas".
- **Meta a menos de 1R** (pendiente de Yasser del 26 oct): `metaCorta()` en risk.js (stop medido en cripto/oro, stop de la zona en índices). Si la meta 1 queda a menos de 1R del stop:
  no sale el aviso de "entró a zona" en #sesion-ny ni su copia a #agent, no sale la ballena de oro con niveles en #oro-índice, y `recordAlert` la guarda como "meta corta" sin seguirla.
- Pruebas: `test/v439.test.js`. `test/e2e.mjs` da los mismos ❌ que antes de este cambio (está desactualizado respecto a v4.22+ y no tiene red).

## Backtests de entradas (rama `backtest-c`, no toca `main`)
- Reglas congeladas y código en `backtest/` (REGLAS_C/D/E.md, c.py, d.py, e.py); corren en GitHub Actions; resultados en ramas `backtest-c-resultados`, `backtest-d-resultados`, `backtest-e-resultados`.
- C (26 oct; neutralización 5m + retroceso 1m; BTC/SOL/oro/Dow/Nasdaq): no pasa. D (29 oct; zona diaria OB/máx/mín + vela de mayor volumen 15m; Dow/Nasdaq): no pasa (33 trades; −0,58R / +0,01R).
- E (12 nov; zona = vela diaria anterior; E-1 tres toques + BOS, E-2 ruptura con FVG u OB 3×): ver `backtest-e-resultados`.
- #auto-trade en papel al 12 nov: 3 de 11 ganadas, R promedio −0,48 con comisión (−0,18 bruto); faltan 39 para juzgar.

## v4.40 · #auto-trade: la medición ya no depende del canal (12 nov 2026)
- Hallazgo: el canal #auto-trade NUNCA se creó (el bot no tiene "Gestionar canales": HTTP 403). Los trades en papel sí se guardaron (kv), pero ningún aviso salió en Discord,
  y cuando un aviso fallaba se cortaba la búsqueda de entradas en los otros mercados de esa vela. `/health` decía ✅ porque el error se borraba fuera de sesión.
- Arreglo: los avisos fallidos ya no cortan nada (`AT.postErr`), y `/health` y `estado` muestran el error de forma permanente hasta que un aviso salga bien.
- Para verlo en Discord: Yasser crea un canal de texto llamado exactamente `auto-trade` (el bot lo encuentra por nombre) o le da al bot el permiso "Gestionar canales".

## v4.41 · Guía de los libros para TITO (13 nov 2026)
- `src/guia.js` → `GUIA_LIBROS`: bloque que se añade DESPUÉS de `AI_PROMPT + SENT_NOTE` en `tito.js`. **`AI_PROMPT` no se tocó** (`test/guia.test.js` fija su hash).
  Para quitarla: dejar `GUIA_LIBROS = ""`. Yasser lo aprobó ("Hacemos tus recomendaciones", 13 nov).
- Contenido: lectura de arriba hacia abajo (tendencia, impulso/retroceso, vela dominante, soporte/resistencia, extremos de la semana anterior),
  invalidación por temporalidad, velas de rechazo como confluencia (no gatillo), camino a la meta, no promediar en contra, rachas y sobreoperar, desapego del resultado.
- Fuentes: "Estrategias para no perder", "La disciplina del inversor" (Douglas), "101 preguntas", "Candlestick Trading Bible".

## Backtests F, G y H (12–13 nov 2026; rama `backtest-c`)
- Datos: velas de 1 hora de Dukascopy, Dow/Nasdaq/oro/BTC, 2017–2021 y 2022–oct 2026 (caché de Actions `velas-1h-*-v2`; con caché cada corrida tarda ~30 s).
- F (extremo semanal + BOS/FVG 4H dentro de la vela diaria de mayor volumen de la semana): no pasa.
- G-2 (libro de velas: tendencia + retroceso a la media de 21): no pasa.
- G-1 (extremo semanal + pin/envolvente 4H, meta el otro extremo, ≥2R): pasó 2022–2026 (+0,27R / +0,17R, 364 trades) pero NO se confirmó en 2017–2021 (−0,37R / +0,29R). No aprobada.
- H (dirección de G-1 + entradas por sesión NY/Noche con ruptura de estructura 1H, stop en el extremo de la estructura, reentrar solo a favor): no pasa (2017–2021 −0,09R, 261 trades; 2022–2026 +0,05R, 364 trades; mitades −0,42 / +0,14 / −0,10 / +0,21). NY mejor que Noche.
- Ruido de referencia: sobre paseos aleatorios, con ~2.350 trades el R bruto sale entre −0,03 y +0,07 por pura suerte; con 300 trades el margen es de ±0,15R o más.

## v4.44–v4.45 · Híbrido en papel (1 dic 2026)
- Yasser pone la dirección del día en #agent hablando normal ("hoy oro en venta, meta 4120", "no operes oro hoy"); el bot repite lo que entendió y pide **sí**. Atajos `hb …` siguen.
- `src/hibrido.js`: sesiones NY 9:30–12:30 ET y 10 PM–1 AM PR; espera 45 min; entra solo a favor (cierre de 5 min rompe la vela anterior); hasta 3 posiciones, suma solo con +1R; stop común que solo sube; −2R por sesión y mercado; oro y BTC con precios de Binance. Simulación pura y determinista (`simulate`) recalculada en cada vela de 5 min; avisos en #hibrido.
- Mide: si la dirección de Yasser acierta por sesión (30+) y R neto del bot (50+). Reglas: `server/REGLAS_HIBRIDO.md`. Pruebas: `test/hibrido.test.js`.

## v4.46 · Lectura tipo Copilot (1 dic 2026)
- `src/lectura.js`: copia la forma de leer del AI Copilot de TradingView, sin IA y con velas de Binance: rango de 40 velas, estructura (BOS/CHoCH con pivotes de 2), premium/descuento vs el swing de 120 velas, FVG sin llenar (≥0,2 ATR, últimas 60), OB de la última ruptura, confluencias (estructura, EMA20/EMA50/SMA200, MACD, RSI14, estocástico, volumen, posición en rango, tendencia 4H) → veredicto y confianza; zonas de compra/venta y liquidez (día/semana anterior, extremos del rango).
- Comando en #agent: `lectura`, `lectura oro`, `lectura btc 4h`. Publica sola en #lectura a las 9:00 ET (lun–vie) y 9:30 PM PR (dom–jue), oro y BTC en 1H. Guarda la última lectura en `kv lecturas`; el híbrido la sugiere como zona/meta al poner la dirección.

## v4.49 (16 dic 2026) · Radar: misma wallet ≥ $3M (Hyperliquid) + "EN" más estricto
- `src/hyper.js` (nuevo): WebSocket `wss://api.hyperliquid.xyz/ws` (env `HYPER_WS`), trades de BTC y SOL. Cada trade trae `users = [comprador, vendedor]`; se suma por wallet y por minuto (90 min en memoria, no se guarda en disco).
- A++ nuevo en el Radar (BTC/SOL): una misma wallet con **$3M o más netos** (compras − ventas, o al revés en un alto) dentro de la zona del nivel en la última hora. Neto para que no cuenten los creadores de mercado. Una vez por wallet, nivel y día. Se guarda en `radarLog` (`wallet`, `walletUsd`).
- La regla de orden ≥ $5M sigue saliendo de Binance (sin wallet).
- "EN nivel" = precio a una banda del nivel (antes dos): ya no marca niveles lejanos o rotos.
- `radar` en #agent muestra al final el estado de Hyperliquid (conectado / sin conexión).
- Sin probar en vivo: el contenedor de Claude no llega a api.hyperliquid.xyz. Confirmar con `radar` tras el despliegue.

## v4.50 (16 dic 2026) · Tablero de zonas en #sesion-ny
- Al empezar cada sesión (Asia, Londres, NY) sale un mensaje con Dow, Oro y Nasdaq: sus 4 zonas (alto/mínimo de ayer y de la semana pasada) y lo cerca que está el precio de cada una en %, la más cercana primero. Una vez por sesión (`done["zonas|<sesión>"]`); si el servidor arranca a mitad de sesión, sale en el primer minuto.
- `radar zonas` en #agent lo muestra al momento.

## v4.51 (16 dic) · Se quita el tablero de zonas automático de #sesion-ny (Yasser no lo quiere). Queda solo `radar zonas` a pedido.

## v4.52 (16 dic 2026) · Radar: zonas mensuales + un aviso por zona y por sesión
- Zonas nuevas M+ / M− = alto y mínimo del mes calendario pasado (velas diarias: Binance 1d para oro/BTC/SOL, Yahoo 1d para Nasdaq/Dow; se guarda en memoria por mes). Si falla el dato mensual, el radar sigue con diario y semanal.
- Avisos: por cada zona y sesión (Asia, Londres, NY) sale como máximo un "llegó al nivel" y un aviso de setup (barrido/OB). Antes podía repetir por cada barrido u OB nuevo.
- Sin tablero automático (v4.51). `radar` y `radar zonas` en #agent incluyen las mensuales.

## v4.53 (16 dic 2026) · Mensajes del Radar en formato corto
- Llegada: "📍 **Oro** tocó el **mínimo de ayer** (3,677)" + "Precio · hora · sesión". Setup: "🟢 **Nasdaq · COMPRA** en el **mínimo semanal** (…)" + "Barrido + OB + FVG" + precio. A++: 2 líneas (orden $XM o wallet $XM).
- Sin rangos de OB/FVG, sin CHoCH, sin múltiplo de volumen, sin notas grises. Niveles: "alto/mínimo de ayer", "semanal", "mensual".
- `radar` = una línea por mercado (en zona / lejos con la más cercana en %), y al final "Wallets: conectado/sin conexión".

## v4.54 (17 dic 2026) · Radar: solo niveles semanales y mensuales + estrategia J (no pasa)
- Yasser (17 dic): "solamente máximo, mínimo, semanal y/o mensual". El 16 dic ya lo había pedido así, pero en la pregunta quedó marcado "diario, semanal y mensual".
  Ahora `LV_ON = ["W","M"]` / `onLv` en `src/radarny.js`: el diario (D±) se sigue calculando (sirve para la banda) pero no se publica ni sale en `radar` / `radar zonas`.
- Estrategia J (pedido de Yasser): en zona semanal/mensual, barrido de la liquidez de la sesión anterior (Asia/Londres/NY) en 5 min y entrada a favor.
  Reglas congeladas y código en la rama `backtest-c` (`backtest/REGLAS_J.md`, `backtest/j.py`, resultados en `backtest/resultados_j/`).
  **No pasa**: 2017–2021 −0,67R neto (3.934 trades; bruto −0,01), 2022–2026 −0,46R (4.069; bruto −0,05). Con zona estricta (±0,3 % del nivel): −0,73 / −0,40.
  Con Solana (Binance 5 min, sep 2020–oct 2026, comisión 0,1 %): SOL sola −0,31R (195 trades, 2020–21) y −0,43R (778, 2022–26); bruto ≈ 0. No pasa.
  Bruto ≈ 0 = sin ventaja; los stops medianos son de 0,07 % del precio y el costo se come todo.
  En 1 min (Dukascopy 1m 2017–2026 vía GitHub Actions `backtest-j1m`, trades en rama `backtest-j1m-resultados`; SOL de Binance): 5 mercados −1,18R neto (3.481 trades, 2017–21) y −0,86R (4.071, 2022–26); bruto +0,04 / −0,02; stop mediano 0,04–0,05 %. Ningún mercado, sesión ni nivel da positivo neto (el mejor: Nasdaq 2022–26 −0,21R). **No pasa.** No relanzar.
  Variantes K (rama `backtest-c`, `backtest/REGLAS_K.md`, `k.py`): stop holgado (−0,5 ATR 1 h), confirmación (cierre sobre el máximo del barrido), las dos, y piso de riesgo 0,15 %. **Ninguna pasa** (mejor: K3 −0,15/−0,11R). Solo Nasdaq con piso de riesgo da + en ambos periodos (+0,12/+0,03R) pero falla 2022–may 2024: no automatizar.
- Silencio de noche y fin de semana (Yasser marcó las 4 opciones, 17 dic): `quietHours()` en `src/util.js` = fuera de L–V 7:00 AM–5:30 PM hora de NY (8:00 AM–6:30 PM PR en invierno).
  No publican en ese tiempo (se sigue midiendo y guardando): #mega-ballenas, #wallet-tracking, ballenas del oro (#oro-índice) y sus "siguen…", Ai Crypto, #hibrido, VG QUANT (reenvío y resultado), cierres de #auto-trade, resultados de confirmación 15 min.
  Radar: Asia y Londres quitadas de `SESS` (solo NY 7:00 AM–12:30 PM ET). #lectura: se quitó la de 9:30 PM PR. Resumen semanal de #resultados: lunes 8:00 AM PR (antes domingo 6 PM).
  Siguen a cualquier hora: avisos de fallo del sistema en #agent, respuestas a comandos, #diario-de-trades (trades de Yasser) y la edición de #sentimiento. Para quitar el silencio: kv `nocheOff = true`.

## v4.55 (30 dic 2026) · Radar: solo cerca del nivel, con stop, meta y resultado
- Error corregido: `touchInfo` solo miraba un lado del nivel, así que un mínimo mensual roto (precio 11–17 % más abajo) contaba como "tocado" y salía COMPRA. Ahora la vela tiene que pasar por la zona.
- `RP.maxDist = 0.007`: ningún aviso (llegada, setup ni A++) si el precio está a más de 0,7 % del nivel. Si vuelve, avisa entonces.
- Cada setup trae stop (extremo de la última hora, mínimo 0,3 % = `MIN_STOP`) y meta 1 a 1 (`planOf`).
- Resultado en #sesion-ny con velas de 5 min hasta las 4:00 PM ET: meta, stop o cierre (`settle`, `radarFollow`; kv `radarTrades`). Sin velas: "sin datos", no se inventa. Si una vela toca stop y meta, cuenta stop.
- Comando `radar resultados` en #agent: récord por mercado, con y sin comisión (índices sin comisión).
- Repetición 16–30 dic con velas reales: BTC pasa de 13 avisos a 2 (1 stop, 1 cierre); Dow de 8 a 7 (6 metas, 1 stop). Muestra muy pequeña: sigue siendo información, no señal validada.
- El Radar decide con velas de 15 min; solo el resultado se mide en 5 min.

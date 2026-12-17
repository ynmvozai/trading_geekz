# Estrategia J — reglas CONGELADAS (17 dic 2026, antes de correr)

Pedido de Yasser (17 dic): solo máximos y mínimos **semanales y/o mensuales**; en 5 min y 1 min se busca
**Previous Session Liquidity Sweep** y se entra en la dirección de esa toma de liquidez.

## Datos
- Dow, Nasdaq, oro y BTC · Dukascopy 5 min (rama `datos-5m`) · 2017–2021 y 2022–oct 2026. (Solana no tiene datos aquí.)
- Semana alineada a las 5:00 PM de Nueva York (domingo). Mes = mes calendario (fecha de NY + 7 h).

## Niveles
- PWH/PWL = máximo/mínimo de la semana anterior. PMH/PML = máximo/mínimo del mes calendario anterior.
- Zona del nivel: a 0,15 % o menos del nivel (o más allá).

## Sesiones (hora de Nueva York; las mismas del Radar)
- Asia 8:00–11:00 PM (dom–jue) · Londres 2:00–5:00 AM (lun–vie) · Nueva York 7:00 AM–12:30 PM (lun–vie).
- Sesión anterior = la última sesión terminada (Asia → Londres → Nueva York → Asia…). Su máximo y mínimo salen de sus velas de 5 min.

## Gatillo (compra; la venta es el espejo)
- Dentro de una sesión, una vela de 5 min:
  1. su mínimo pasa por debajo del **mínimo de la sesión anterior** y **cierra por encima** de él (barrido), y
  2. su mínimo está en la zona de un mínimo semanal o mensual (≤ nivel + 0,15 %).
- Entrada al cierre de esa vela. Stop: mínimo de esa vela. Meta: **2R**.
- Una entrada por sesión, mercado y dirección.
- Salida con velas de 5 min: stop o meta; si una vela toca ambos, cuenta stop. Si a las 24 h no tocó nada, se cierra a mercado.
- Costo ida y vuelta: Dow 3 puntos · Nasdaq 1 punto · oro 0,6 USD · BTC 0,1 %.

## Vara (decide)
- Aprueba si: 50+ trades y R promedio > 0 **después de costo** en 2017–2021 **y** en 2022–2026.

## Solo se reportan (no deciden)
- Meta 1R, 1,5R y 3R; meta = el otro extremo de la sesión anterior (si queda a ≥ 1R).
- Por mercado, por nivel (semanal / mensual / los dos), por sesión, compras/ventas, por mitades.
- 1 min: no hay velas de 1 min en el repositorio para 2017–2026. Si 5 min promete, se bajan y se repite con gatillo en 1 min.

## J en 1 min (añadido 17 dic 2026, antes de correr)
- Mismas reglas exactas, pero todo con velas de **1 min** (barrido, entrada, stop en el mínimo de la vela de 1 min, meta 2R, 24 h máximo).
- Datos: Dukascopy 1 min (Dow, Nasdaq, oro, BTC) y Binance 1 min (Solana, sep 2020–oct 2026). Misma vara.

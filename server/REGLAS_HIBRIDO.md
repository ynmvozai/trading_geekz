# Híbrido · reglas (v4.44, 1 dic 2026) — PAPEL

Idea de Yasser (30 nov): él pone la dirección con su lectura macro; el bot solo ejecuta a favor, varias entradas,
sin promediar en contra y con riesgo controlado. Precios de Binance futuros. **No envía órdenes reales.**

## Órdenes (canal #agent, solo el dueño)
- `hb venta oro` / `hb compra btc` → dirección del día; vale hasta la 1:00 AM de PR (cubre NY y la de las 10 PM).
- `hb venta oro meta 4120` → cierra todo al llegar a la meta (zona de liquidez de 1–4H).
- `hb venta oro zona 4180 4195` → no entra hasta que el precio toque esa zona (OB de 1H).
- `hb nada oro` / `hb cerrar oro` → sin dirección; lo abierto se cierra en la próxima vela.
- `hb estado` · `hb registro` · `hb apagar` · `hb encender` · `hb ayuda`.

## Cómo opera (velas de 5 min, oro y BTC)
- Sesiones: NY 9:30–12:30 ET (lun–vie) y 10 PM–1 AM PR (dom–jue).
- Espera 45 min al abrir la sesión (las 3 velas de 15 min de Yasser).
- Entrada: una vela de 5 min cierra por encima del máximo de la anterior (compra) o por debajo del mínimo (venta), solo a favor de la dirección.
- Stop: extremo de las últimas 6 velas de 5 min + 0,05 %. Riesgo entre 0,15 % y 1,2 % del precio.
- Sumas: hasta 3 posiciones en total. Solo suma si el cierre ya va 1R (de la primera) a favor de la última entrada. Nunca promedia en contra.
- Stop común: todas comparten el stop, que solo se mueve a favor (extremo de las últimas 6 velas).
- Salida: stop común, meta (si la dio), cambio o retiro de la dirección, o fin de sesión.
- Guardián: si la sesión llega a −2R neto en ese mercado, no entra más. `hb apagar` lo detiene todo.
- Costo: oro 0,14 USD por onza; BTC 0,1 %.

## Qué se mide
1. **Tu dirección:** por sesión, si el precio cerró a favor de tu dirección respecto a la apertura (30+ sesiones para juzgar).
2. **El bot:** R neto con costo de cada posición. Vara: 50+ posiciones con R promedio > 0.
Si las dos pasan → mismo motor en Axi MT5 demo con guardián. Cuentas reales: nunca sin aprobación de Yasser.

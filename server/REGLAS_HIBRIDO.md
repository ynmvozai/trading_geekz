# Híbrido · reglas (v4.44–v4.45, 1 dic 2026) — PAPEL

Idea de Yasser (30 nov): él pone la dirección con su lectura macro; el bot solo ejecuta a favor, varias entradas,
sin promediar en contra y con riesgo controlado. Precios de Binance futuros. **No envía órdenes reales.**

## Órdenes (canal #agent, solo el dueño) · v4.45: se le habla normal
El bot repite lo que entendió y pide **sí** antes de aplicarlo. Las preguntas (con "?" o que empiezan con qué/cómo/crees…) siguen yendo a TITO.
- "hoy oro en venta" / "voy largo en btc" → dirección del día; vale hasta la 1:00 AM de PR (cubre NY y la de las 10 PM).
- "oro en venta, meta 4120" → cierra todo al llegar a la meta (zona de liquidez de 1–4H).
- "oro en venta, zona 4180 a 4195" → no entra hasta que el precio toque esa zona (OB de 1H).
- "no operes oro hoy" / "cierra oro" → sin dirección; lo abierto se cierra en la próxima vela.
- "cómo va el híbrido" · "registro del híbrido" · "apaga el híbrido" · "enciende el híbrido" · "ayuda del híbrido".
- Atajos que siguen funcionando: `hb venta oro`, `hb estado`, etc.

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

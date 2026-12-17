# Reglas K (congeladas antes de correr, 17 dic 2026)
Base = J (barrido de la sesión anterior en zona semanal/mensual ±0,15 %, velas de 5 min, una entrada por sesión y lado, 24 h máx., stop gana en empate, costos de f.py, SOL 0,1 %).
J falló porque el stop era diminuto (0,07 %) y el costo se lo comía (bruto ≈ 0). K prueba 4 variantes fijas, nada más:
- K1 stop holgado: entrada al cierre de la vela del barrido; stop = mínimo del barrido − 0,5 × ATR14 de 1 h.
- K2 confirmación: tras el barrido, esperar hasta 12 velas (1 h) un cierre por encima del máximo de la vela del barrido; entrada a ese cierre; stop = mínimo desde el barrido.
- K3 = K2 con el stop de K1 (mínimo desde el barrido − 0,5 × ATR14 1 h).
- K4 = J sin trades con riesgo < 0,15 % del precio.
Metas: 2R (principal), 1R, 3R y "sesion" (extremo opuesto de la sesión anterior, si está a ≥ 1R).
Vara: una variante pasa solo si con meta 2R da R neto > 0 con ≥ 50 trades en 2017–2021 Y en 2022–2026 Y en las 4 mitades (por ser 4 intentos, se exige más).

## Resultado (17 dic 2026, 5 min, US30/NAS/XAU/BTC + SOL)
Ninguna pasa. R neto meta 2R (2017–21 / 2022–26): K1 −0,19/−0,13 · K2 −0,23/−0,18 · K3 −0,15/−0,11 · K4 −0,12/−0,22. Bruto ≤ 0 en casi todo: el stop holgado quita el costo pero no aparece ventaja.
Único subgrupo positivo en ambos periodos (de ~60 mirados): K4 Nasdaq (+0,12 / +0,03R), pero la mitad 3 (2022–may 2024) da −0,04R → no cumple la vara; probable azar. Solo para vigilar.

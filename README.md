# BTC a la vista

Revisa si tu bitcoin tiene la clave pública a la vista.

Un computador cuántico capaz de romper claves partiría de una **clave pública**. Mientras la tuya no esté publicada en la cadena, no tiene por dónde empezar. Esta página te dice, dirección por dirección, en cuál de los dos casos estás.

Es una página de un solo archivo. No tiene servidor, no pide registro y nunca pide tu frase semilla.

**Úsala aquí: https://nicodopa.github.io/btc-alavista/**

## Cómo usarla

1. Abre el enlace de arriba, o descarga `index.html` y ábrelo en tu navegador. No necesita instalación.
2. Pega tus direcciones, o la clave pública extendida de tu billetera (`zpub`, `ypub` o `xpub`).
3. Pulsa **Revisar**. La página pregunta a mempool.space si ya se gastó desde cada dirección y, si no responde, a blockstream.info.

Si prefieres que nada salga de tu navegador, usa **Revisar sin conexión, solo por el tipo de dirección**. Funciona sin conexión, pero para la mayoría de las direcciones solo puede decir "depende".

## Qué significa el resultado

| Resultado | Qué pasa | Cuándo ocurre |
|---|---|---|
| Clave pública oculta | En la cadena solo está la huella de la clave pública | Direcciones `1…`, `3…` o `bc1q…` con saldo, desde las que nunca se envió |
| Clave pública a la vista | La clave pública está publicada y la dirección guarda saldo | Direcciones reutilizadas después de enviar, direcciones `bc1p…` (Taproot) y claves públicas directas de 2009 y 2010 |
| Vacía | Ya no guarda saldo: no hay nada en riesgo | Direcciones gastadas por completo |
| Sin uso | No tiene movimientos | Direcciones nuevas |

## Qué no puede ver

- **Claves publicadas por otra vía.** La página solo sabe si se gastó desde esa dirección. Si la misma clave se usó en otra dirección o firmó un mensaje público, también quedó a la vista y aquí aparecerá como oculta.
- **Billeteras multifirma.** Todavía no deriva sus direcciones; se pueden pegar sueltas.
- **Billeteras muy grandes.** El recorrido se detiene tras 20 direcciones seguidas sin uso y revisa hasta 120 por rama.

Hoy no existe un computador cuántico capaz de romper claves. Tener la clave pública a la vista no significa que te vayan a robar mañana: significa que ese bitcoin sería el primero a su alcance si llega a existir.

## Privacidad

- **Lo que pegas no sale hacia nosotros.** No hay servidor propio, cookies ni almacenamiento.
- **La clave extendida nunca sale de tu navegador.** Las direcciones se calculan ahí mismo.
- **El explorador sí ve tu IP y las direcciones consultadas**, y puede deducir que son de la misma persona. Es el mismo nivel de privacidad de una billetera que no usa nodo propio. Para que no vea tu IP, usa Tor o una VPN.
- **Si pegas una frase semilla o una clave privada, la página la borra al instante** y te avisa. Ninguna herramienta necesita tu semilla para revisar esto.

## No confíes: verifica

- **Lista cerrada de conexiones.** La regla de seguridad (CSP) al inicio de `index.html` solo permite conectarse a `mempool.space` y `blockstream.info`. Cualquier otro destino lo bloquea el propio navegador.
- **Código fijado.** La misma regla lleva el `sha256` del programa y del estilo. Si alguien los altera, el navegador no los ejecuta.
- **Armado reproducible.** `index.html` sale de `src/` con `node tools/armar.js`, siempre idéntico. La integración continua lo comprueba en cada cambio.
- **Sin dependencias.** Todo el código está en este repositorio. No se descarga nada de terceros.
- **Pruebas contra vectores oficiales.** `node pruebas/nucleo.test.js` valida las funciones de hash, la lectura de direcciones y la derivación con los vectores de los BIP 44, 49, 84 y 86.

## Desarrollo

```
src/nucleo.js     lógica pura: validar direcciones, derivar, veredicto
src/app.js        la página: lectura, consultas y resultado
src/estilo.css    estilo
src/pagina.html   plantilla
tools/armar.js    genera index.html
pruebas/          pruebas del núcleo
```

```
node pruebas/nucleo.test.js   # pruebas
node tools/armar.js           # genera index.html
```

Solo hace falta Node. Después de cambiar algo en `src/`, hay que volver a armar y subir también `index.html`.

## Créditos y licencia

Código bajo licencia MIT. Las tipografías Unbounded y Manrope se distribuyen bajo la SIL Open Font License 1.1.

Información educativa. No es asesoría financiera.

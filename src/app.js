/* BTC a la vista: la página. Lee lo que pega el usuario, consulta (si él lo pide) y pinta el resultado. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const HUECO = 20;       // direcciones seguidas sin uso para dar por terminada una billetera
  const TOPE = 120;       // máximo de direcciones por rama
  const TOPE_SUELTAS = 60;
  const PAUSA = 140;      // ms entre consultas, para no saturar al explorador

  const entrada = $("entrada"), alerta = $("alerta");
  const resultados = $("resultados"), progreso = $("progreso");
  let corte = null;

  // ---------- armado de elementos (siempre con textContent: nada de lo pegado se interpreta como HTML) ----------
  function el(tag, attrs, ...hijos) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (k === "class") e.className = v; else if (k.startsWith("data-")) e.setAttribute(k, v); else e[k] = v;
    }
    for (const h of hijos) if (h != null) e.append(h);
    return e;
  }
  function icono(nombre) {
    const ns = "http://www.w3.org/2000/svg";
    const s = document.createElementNS(ns, "svg"), u = document.createElementNS(ns, "use");
    s.setAttribute("aria-hidden", "true");
    u.setAttribute("href", "#i-" + nombre);
    s.append(u);
    return s;
  }
  const btc = (sats) => (sats / 1e8).toLocaleString("es", { minimumFractionDigits: 2, maximumFractionDigits: 8 }) + " BTC";
  const plural = (n, uno, varios) => `${n.toLocaleString("es")} ${n === 1 ? uno : varios}`;

  // ---------- textos ----------
  const NOMBRE_TIPO = {
    p2pkh: "dirección clásica (1…)", p2sh: "dirección de script (3…)", "p2sh-p2wpkh": "dirección de script (3…)",
    p2wpkh: "SegWit (bc1q…)", p2wsh: "SegWit de script (bc1q…)", p2tr: "Taproot (bc1p…)", p2pk: "clave pública directa",
  };
  const INVALIDA = {
    suma: "Le falta o le sobra algún carácter: la suma de verificación no cuadra. Cópiala de nuevo completa.",
    pruebas: "Es de la red de pruebas de Bitcoin. Lo que guarda no tiene valor.",
    futura: "Es de un tipo de dirección que la red todavía no usa.",
    "otra-moneda": "Tiene formato válido, pero no es de Bitcoin.",
    formato: "No parece una dirección de Bitcoin.",
    "extendida-suma": "La clave pública extendida está incompleta o mal copiada.",
    "extendida-pruebas": "Esa clave es de la red de pruebas de Bitcoin.",
    "extendida-multifirma": "Esa clave es de una billetera multifirma. Esta versión todavía no las deriva: pega las direcciones sueltas.",
    "extendida-desconocida": "No reconozco ese tipo de clave extendida. Pega las direcciones sueltas.",
  };
  const SECRETO = {
    semilla: ["Eso parece una frase semilla. La borré.", "Con esa frase cualquiera puede llevarse tus fondos. No la escribas en ninguna página, tampoco en esta. Aquí solo van direcciones o claves públicas."],
    privada: ["Eso parece una clave privada. La borré.", "Con ella cualquiera puede gastar tus fondos. No la pegues en ninguna página. Aquí solo van direcciones o claves públicas."],
    hex64: ["Eso no es una dirección. Lo borré por precaución.", "Son 64 caracteres hexadecimales: puede ser el identificador de una transacción, pero también una clave privada."],
  };
  function explicar(f) {
    const saldo = f.est ? btc(f.est.saldo) : null;
    const v = f.veredicto;
    if (v.nivel === "vista" && v.causa === "tipo") {
      const porque = f.tipo === "p2pk"
        ? "Esto es una clave pública completa, como las que usaba el bitcoin minado en 2009 y 2010."
        : "Las direcciones Taproot guardan la clave pública en la propia cadena desde que reciben.";
      return {
        ico: "abierto", titulo: "Clave a la vista",
        detalle: `${porque} ${saldo ? `Tiene ${saldo}.` : "Todo saldo que tenga queda en el grupo expuesto."}`,
        hacer: "Para dejar la clave oculta, esos fondos tendrían que pasar a una dirección bc1q desde la que nunca se haya gastado.",
      };
    }
    if (v.nivel === "vista") return {
      ico: "abierto", titulo: "Clave a la vista",
      detalle: `Ya se gastó desde esta dirección, y al gastar la clave pública queda publicada. Todavía guarda ${saldo}.`,
      hacer: "Ese saldo quedaría con la clave oculta en una dirección nueva. Y conviene no volver a recibir en esta.",
    };
    if (v.nivel === "oculta") return {
      ico: "cerrado", titulo: "Clave oculta",
      detalle: `Nunca se ha gastado desde esta dirección. En la cadena solo está la huella de la clave. Guarda ${saldo}.`,
      hacer: "No hace falta moverla. El día que gastes desde ella, que no quede saldo: las billeteras actuales mandan el vuelto a una dirección nueva por sí solas.",
    };
    if (v.nivel === "depende") return {
      ico: "duda", titulo: "Depende de si ya gastaste desde ella",
      detalle: "Este tipo de dirección publica solo la huella de la clave. La clave queda a la vista recién cuando gastas. Si recibiste y nunca gastaste desde ella, sigue oculta.",
      hacer: 'Pulsa "Revisar" para consultarlo.',
    };
    if (v.nivel === "nueva") return { ico: "cerrado", titulo: "Sin uso", detalle: "No tiene movimientos. Su clave sigue oculta." };
    return {
      ico: "vacio", titulo: "Vacía",
      detalle: v.publicada ? "Ya no guarda saldo, así que no hay nada en riesgo. Su clave pública sí quedó publicada." : "Ya no guarda saldo, así que no hay nada en riesgo.",
      hacer: v.publicada ? "Mejor no volver a recibir en ella." : null,
    };
  }

  // ---------- red ----------
  const espera = (ms, senal) => new Promise((ok, mal) => {
    const t = setTimeout(ok, ms);
    senal.addEventListener("abort", () => { clearTimeout(t); mal(new DOMException("detenido", "AbortError")); }, { once: true });
  });
  // Dos exploradores: se usa el primero y, si falla, se pasa al segundo por el resto de la revisión.
  const SERVIDORES = [["mempool.space", "https://mempool.space/api"], ["blockstream.info", "https://blockstream.info/api"]];
  let turno = 0;
  async function estado(dir, senal) {
    for (;;) {
      try { return await pedirEstado(SERVIDORES[turno][1], dir, senal); }
      catch (e) {
        if (e.name === "AbortError" || turno >= SERVIDORES.length - 1) throw e;
        turno++;
      }
    }
  }
  async function pedirEstado(base, dir, senal) {
    for (let intento = 0; ; intento++) {
      const r = await fetch(`${base}/address/${dir}`, { signal: senal, credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store" });
      if (r.status === 429 && intento < 2) { await espera(1500 * (intento + 1), senal); continue; }
      if (!r.ok) throw new Error(r.status === 429 ? "el explorador pidió bajar el ritmo" : `el explorador respondió ${r.status}`);
      const j = await r.json(), c = j.chain_stats, m = j.mempool_stats;
      return {
        recibidoN: c.funded_txo_count + m.funded_txo_count,
        gastadoN: c.spent_txo_count + m.spent_txo_count,
        saldo: c.funded_txo_sum + m.funded_txo_sum - c.spent_txo_sum - m.spent_txo_sum,
      };
    }
  }

  // ---------- lectura en vivo ----------
  function avisar(titulo, texto) {
    alerta.replaceChildren(el("strong", {}, titulo), " ", texto);
    alerta.hidden = false;
  }
  function familiasPegadas() {
    return Nucleo.separar(entrada.value).map((t) => Nucleo.clasificar(t)).filter((c) => c.clase === "extendida").map((c) => c.extendida);
  }
  function alEscribir() {
    const s = Nucleo.secreto(entrada.value);
    if (s) {
      entrada.value = "";
      avisar(SECRETO[s][0], SECRETO[s][1]);
    } else if (entrada.value.trim()) alerta.hidden = true;
    $("cajaTipo").hidden = !familiasPegadas().some((x) => x.familia === "xpub");
  }
  entrada.addEventListener("input", alEscribir);

  // ---------- revisión ----------
  function ocupado(si) {
    $("revisar").disabled = si;
    $("soloTipo").hidden = si;
    $("cancelar").hidden = !si;
    if (!si) progreso.textContent = "";
  }
  $("cancelar").addEventListener("click", () => corte && corte.abort());
  $("revisar").addEventListener("click", () => revisar(true));
  $("soloTipo").addEventListener("click", () => revisar(false));

  // enLinea: true consulta el historial en un explorador; false revisa solo el tipo de dirección, sin red
  async function revisar(enLinea) {
    alEscribir();
    const piezas = Nucleo.separar(entrada.value);
    if (!piezas.length) { if (alerta.hidden) avisar("Falta algo que revisar.", "Pega al menos una dirección."); return; }
    const leidas = piezas.map((t) => ({ entrada: t, ...Nucleo.clasificar(t) }));
    const extendidas = leidas.filter((l) => l.clase === "extendida");

    if (extendidas.length && !enLinea) {
      return avisar("Para revisar una billetera completa hay que consultar el historial.", "Con la clave pública extendida calculo aquí mismo sus direcciones, pero solo el historial dice cuáles se usaron. Usa el botón Revisar, o pega direcciones sueltas.");
    }
    if (extendidas.some((l) => l.extendida.familia === "xpub") && !$("tipoX").value) {
      $("cajaTipo").hidden = false;
      return avisar("Falta un dato.", "Una clave xpub sirve para varios tipos de dirección. Elige con qué empiezan las de tu billetera.");
    }
    if (enLinea && leidas.filter((l) => l.clase === "direccion").length > TOPE_SUELTAS) {
      return avisar("Son muchas direcciones para una sola consulta.", `Pega hasta ${TOPE_SUELTAS} a la vez, o usa la clave pública extendida de la billetera.`);
    }
    alerta.hidden = true;
    turno = 0;

    corte = new AbortController();
    const senal = corte.signal;
    const filas = [], notas = [];
    let hechas = 0, sinUso = 0, respondidas = 0, sinRespuesta = 0, detenido = false;
    const avance = (texto) => { progreso.textContent = texto; };
    ocupado(true);
    resultados.hidden = true;

    try {
      for (const l of leidas) {
        if (l.clase === "invalida") { filas.push({ entrada: l.entrada, invalida: INVALIDA[l.motivo] }); continue; }
        if (l.clase === "direccion") {
          const f = { entrada: l.entrada, tipo: l.tipo, est: null };
          if (enLinea && l.consultable) {
            avance(`Consultando ${++hechas}…`);
            try { f.est = await estado(l.entrada, senal); respondidas++; }
            catch (e) { if (e.name === "AbortError") throw e; f.error = true; sinRespuesta++; }
            await espera(PAUSA, senal);
          }
          f.veredicto = Nucleo.veredicto(f.tipo, f.est);
          filas.push(f);
          continue;
        }
        // clave pública extendida: se derivan sus direcciones aquí y se consulta cada una
        const x = l.extendida, tipo = x.tipo || $("tipoX").value;
        for (const rama of [0, 1]) {
          const nodo = Nucleo.derivar(x, rama);
          let vacias = 0, i = 0;
          for (; i < TOPE && vacias < HUECO; i++) {
            const dir = Nucleo.direccionDe(Nucleo.derivar(nodo, i).clave, tipo);
            avance(`Consultando la dirección ${++hechas} de la billetera…`);
            const est = await estado(dir, senal);
            respondidas++;
            if (est.recibidoN === 0) { vacias++; sinUso++; }
            else {
              vacias = 0;
              filas.push({ entrada: dir, tipo, est, veredicto: Nucleo.veredicto(tipo, est), ruta: `${rama ? "vuelto" : "recepción"} n.º ${i + 1}` });
            }
            await espera(PAUSA, senal);
          }
          if (i >= TOPE && vacias < HUECO) notas.push(`Revisé las primeras ${TOPE} direcciones de ${rama ? "vuelto" : "recepción"} y la billetera sigue. Puede haber más saldo del que aparece aquí.`);
        }
      }
    } catch (e) {
      if (e.name === "AbortError") detenido = true;
      else notas.push("La consulta se cortó porque ninguno de los dos exploradores respondió. Lo que ves abajo está incompleto. Prueba de nuevo en unos minutos.");
    }
    if (detenido) notas.push("Detuviste la revisión antes de terminar. Lo que ves abajo está incompleto.");
    if (sinRespuesta && !respondidas) notas.push("Ninguno de los dos exploradores respondió, así que revisé solo el tipo de dirección. Prueba de nuevo en unos minutos.");
    else if (enLinea && turno > 0 && respondidas) notas.push(`${SERVIDORES[0][0]} no respondió, así que consulté a ${SERVIDORES[turno][0]}.`);
    if (sinUso) notas.push(`Además revisé ${plural(sinUso, "dirección sin uso", "direcciones sin uso")} de la billetera. No se listan.`);
    ocupado(false);
    pintar(filas, notas, enLinea);
  }

  // ---------- resultado ----------
  const ORDEN = { vista: 0, depende: 1, error: 2, oculta: 3, vacia: 4, nueva: 5, invalida: 6 };
  function pintar(filas, notas, enLinea) {
    const validas = filas.filter((f) => f.veredicto);
    const de = (n) => validas.filter((f) => f.veredicto.nivel === n);
    const suma = (l) => l.reduce((s, f) => s + (f.est ? f.est.saldo : 0), 0);
    const vista = de("vista"), oculta = de("oculta"), depende = de("depende");
    const hijos = [];

    if (validas.length) {
      const conSaldo = enLinea && validas.some((f) => f.est);
      const sVista = suma(vista), sOculta = suma(oculta), total = sVista + sOculta;
      let titulo, texto;
      if (vista.length) {
        titulo = vista.length === 1 ? "Una dirección tiene la clave a la vista" : `${vista.length} direcciones tienen la clave a la vista`;
        const pct = Math.round((sVista / total) * 100);
        texto = !conSaldo || total <= 0 ? "Abajo está el detalle de cada una."
          : sOculta > 0 && pct >= 100 ? "Es más del 99% del saldo revisado."
          : sOculta > 0 && pct < 1 ? "Es menos del 1% del saldo revisado."
          : `Es el ${pct}% del saldo revisado.`;
      } else if (depende.length) {
        titulo = "Falta el historial para saberlo";
        texto = "El tipo de dirección es el correcto para mantener la clave oculta. Si ya gastaste desde ellas, solo el historial lo dice.";
      } else if (oculta.length) {
        titulo = "Todo el saldo revisado tiene la clave oculta";
        texto = "Desde ninguna de las direcciones con saldo se ha gastado todavía.";
      } else {
        titulo = "No hay saldo en lo que revisé";
        texto = "Ninguna de estas direcciones guarda fondos ahora.";
      }
      const resumen = el("div", { class: "resumen" }, el("h2", {}, titulo), el("p", {}, texto));
      const partes = [["vista", "Clave a la vista", vista, sVista], ["oculta", "Clave oculta", oculta, sOculta], ["depende", "Por confirmar", depende, 0]].filter((p) => p[2].length);
      if (partes.length) {
        const barra = el("div", { class: "barra" });
        const cifras = el("dl", { class: "cifras" });
        for (const [clave, nombre, lista, sats] of partes) {
          const peso = conSaldo && total > 0 && clave !== "depende" ? sats : lista.length;
          const tramo = el("span", { class: "s-" + clave });
          tramo.style.flex = `${Math.max(peso, 0)} 1 0`;
          barra.append(tramo);
          const dd = conSaldo && clave !== "depende"
            ? el("dd", {}, btc(sats), el("small", {}, plural(lista.length, "dirección", "direcciones")))
            : el("dd", {}, plural(lista.length, "dirección", "direcciones"));
          cifras.append(el("div", {}, el("dt", {}, el("i", { class: "p-" + clave }), nombre), dd));
        }
        resumen.append(barra, cifras);
      }
      hijos.push(resumen);
    }

    const lista = el("ul", { class: "lista" });
    const nivelDe = (f) => (f.invalida ? "invalida" : f.veredicto.nivel);
    for (const f of [...filas].sort((a, b) => ORDEN[nivelDe(a)] - ORDEN[nivelDe(b)] || (b.est ? b.est.saldo : 0) - (a.est ? a.est.saldo : 0))) {
      if (f.invalida) {
        lista.append(el("li", { class: "fila", "data-nivel": "invalida" },
          el("div", { class: "ico" }, icono("duda")), el("h3", {}, "No la pude leer"), el("p", { class: "dir" }, f.entrada),
          el("div", { class: "cuerpo" }, el("p", {}, f.invalida))));
        continue;
      }
      const x = explicar(f);
      const cuerpo = el("div", { class: "cuerpo" }, el("p", {}, x.detalle));
      if (x.hacer) cuerpo.append(el("p", { class: "hacer" }, x.hacer));
      if (f.error) cuerpo.append(el("p", { class: "hacer" }, "No pude consultar su historial."));
      const meta = [NOMBRE_TIPO[f.tipo], f.ruta].filter(Boolean).join(" · ");
      cuerpo.append(el("p", { class: "meta" }, meta.charAt(0).toUpperCase() + meta.slice(1)));
      lista.append(el("li", { class: "fila", "data-nivel": f.veredicto.nivel },
        el("div", { class: "ico" }, icono(x.ico)), el("h3", {}, x.titulo), el("p", { class: "dir" }, f.entrada), cuerpo));
    }
    if (lista.children.length) hijos.push(lista);
    for (const n of notas) hijos.push(el("p", { class: "pie-lista" }, n));
    if (!hijos.length) hijos.push(el("p", { class: "pie-lista" }, "No encontré direcciones con movimientos."));

    resultados.replaceChildren(...hijos);
    resultados.hidden = false;
    resultados.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  }
})();

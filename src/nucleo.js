/* BTC a la vista: núcleo.
 * Todo lo que decide el resultado vive aquí: validar direcciones, derivar las de una
 * clave pública extendida y dar el veredicto. No toca la página ni la red.
 * Solo maneja datos públicos: nunca recibe claves privadas ni semillas. */
const Nucleo = (() => {
  "use strict";

  // ---------- utilidades ----------
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  const deHex = (s) => Uint8Array.from(s.match(/../g) || [], (h) => parseInt(h, 16));
  const utf8 = (s) => new TextEncoder().encode(s);
  const unir = (...p) => {
    const o = new Uint8Array(p.reduce((n, x) => n + x.length, 0));
    let i = 0;
    for (const x of p) { o.set(x, i); i += x.length; }
    return o;
  };
  const aNumero = (b) => BigInt("0x" + (hex(b) || "0"));
  const a32bytes = (n) => deHex(n.toString(16).padStart(64, "0"));

  // Las constantes de SHA-2 salen de raíces de números primos: se calculan en vez de copiarlas.
  function primos(n) {
    const o = [];
    for (let c = 2; o.length < n; c++) if (o.every((p) => c % p)) o.push(c);
    return o;
  }
  function raiz(x, k) { // parte entera de la raíz k-ésima
    const K = BigInt(k);
    let r = 1n << BigInt(Math.ceil(x.toString(2).length / k));
    for (;;) {
      const s = ((K - 1n) * r + x / r ** (K - 1n)) / K;
      if (s >= r) return r;
      r = s;
    }
  }
  const PRIMOS = primos(80).map(BigInt);
  const M32 = 0xffffffffn, M64 = (1n << 64n) - 1n;
  const H256 = PRIMOS.slice(0, 8).map((p) => Number(raiz(p << 64n, 2) & M32));
  const K256 = PRIMOS.slice(0, 64).map((p) => Number(raiz(p << 96n, 3) & M32));
  const H512 = PRIMOS.slice(0, 8).map((p) => raiz(p << 128n, 2) & M64);
  const K512 = PRIMOS.map((p) => raiz(p << 192n, 3) & M64);

  // ---------- SHA-256 ----------
  function sha256(m) {
    const l = m.length, n = ((l + 9 + 63) >> 6) << 6;
    const b = new Uint8Array(n);
    b.set(m); b[l] = 0x80;
    const dv = new DataView(b.buffer);
    dv.setUint32(n - 8, Math.floor(l / 0x20000000));
    dv.setUint32(n - 4, (l << 3) >>> 0);
    const H = Uint32Array.from(H256), w = new Uint32Array(64);
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = w[i - 15], y = w[i - 2];
        const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
        const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
      }
      let a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (let i = 0; i < 64; i++) {
        const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
        const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
        const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
        const t2 = (S0 + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
      }
      H[0] += a; H[1] += bb; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    H.forEach((v, i) => ov.setUint32(i * 4, v));
    return out;
  }

  // ---------- SHA-512 y HMAC (solo para derivar direcciones de una clave extendida) ----------
  const gira = (x, n) => ((x >> n) | (x << (64n - n))) & M64;
  function sha512(m) {
    const l = m.length, n = Math.ceil((l + 17) / 128) * 128;
    const b = new Uint8Array(n);
    b.set(m); b[l] = 0x80;
    const dv = new DataView(b.buffer);
    dv.setBigUint64(n - 8, BigInt(l) * 8n);
    const H = H512.slice(), w = new Array(80);
    for (let o = 0; o < n; o += 128) {
      for (let i = 0; i < 16; i++) w[i] = dv.getBigUint64(o + i * 8);
      for (let i = 16; i < 80; i++) {
        const x = w[i - 15], y = w[i - 2];
        const s0 = gira(x, 1n) ^ gira(x, 8n) ^ (x >> 7n);
        const s1 = gira(y, 19n) ^ gira(y, 61n) ^ (y >> 6n);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) & M64;
      }
      let [a, bb, c, d, e, f, g, h] = H;
      for (let i = 0; i < 80; i++) {
        const S1 = gira(e, 14n) ^ gira(e, 18n) ^ gira(e, 41n);
        const t1 = (h + S1 + ((e & f) ^ (~e & M64 & g)) + K512[i] + w[i]) & M64;
        const S0 = gira(a, 28n) ^ gira(a, 34n) ^ gira(a, 39n);
        const t2 = (S0 + ((a & bb) ^ (a & c) ^ (bb & c))) & M64;
        h = g; g = f; f = e; e = (d + t1) & M64; d = c; c = bb; bb = a; a = (t1 + t2) & M64;
      }
      [a, bb, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) & M64; });
    }
    const out = new Uint8Array(64), ov = new DataView(out.buffer);
    H.forEach((v, i) => ov.setBigUint64(i * 8, v));
    return out;
  }
  function hmac512(clave, msg) {
    let k = clave.length > 128 ? sha512(clave) : clave;
    const kp = new Uint8Array(128);
    kp.set(k);
    const ip = kp.map((x) => x ^ 0x36), op = kp.map((x) => x ^ 0x5c);
    return sha512(unir(op, sha512(unir(ip, msg))));
  }

  // ---------- RIPEMD-160 ----------
  const RL = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15, 7,4,13,1,10,6,15,3,12,0,9,5,2,14,11,8, 3,10,14,4,9,15,8,1,2,7,0,6,13,11,5,12, 1,9,11,10,0,8,12,4,13,3,7,15,14,5,6,2, 4,0,5,9,7,12,2,10,14,1,3,8,11,6,15,13];
  const RR = [5,14,7,0,9,2,11,4,13,6,15,8,1,10,3,12, 6,11,3,7,0,13,5,10,14,15,8,12,4,9,1,2, 15,5,1,3,7,14,6,9,11,8,12,2,10,0,4,13, 8,6,4,1,3,11,15,0,5,12,2,13,9,7,10,14, 12,15,10,4,1,5,8,7,6,2,13,14,0,3,9,11];
  const SL = [11,14,15,12,5,8,7,9,11,13,14,15,6,7,9,8, 7,6,8,13,11,9,7,15,7,12,15,9,11,7,13,12, 11,13,6,7,14,9,13,15,14,8,13,6,5,12,7,5, 11,12,14,15,14,15,9,8,9,14,5,6,8,6,5,12, 9,15,5,11,6,8,13,12,5,12,13,14,11,8,5,6];
  const SR = [8,9,9,11,13,15,15,5,7,7,8,11,14,14,12,6, 9,13,15,7,12,8,9,11,7,7,12,7,6,15,13,11, 9,7,15,11,8,6,6,14,12,13,5,14,13,13,7,5, 15,5,8,11,14,14,6,14,6,9,12,9,12,5,15,8, 8,5,12,9,12,5,14,6,8,13,6,5,15,13,11,11];
  const KL = [0, 0x5a827999, 0x6ed9eba1, 0x8f1bbcdc, 0xa953fd4e];
  const KR = [0x50a28be6, 0x5c4dd124, 0x6d703ef3, 0x7a6d76e9, 0];
  function ripemd160(m) {
    const l = m.length, n = ((l + 9 + 63) >> 6) << 6;
    const b = new Uint8Array(n);
    b.set(m); b[l] = 0x80;
    const dv = new DataView(b.buffer);
    dv.setUint32(n - 8, (l << 3) >>> 0, true);
    dv.setUint32(n - 4, Math.floor(l / 0x20000000), true);
    const rol = (x, s) => (x << s) | (x >>> (32 - s));
    const f = (j, x, y, z) =>
      j < 16 ? x ^ y ^ z : j < 32 ? (x & y) | (~x & z) : j < 48 ? (x | ~y) ^ z : j < 64 ? (x & z) | (y & ~z) : x ^ (y | ~z);
    let h0 = 0x67452301, h1 = 0xefcdab89 | 0, h2 = 0x98badcfe | 0, h3 = 0x10325476, h4 = 0xc3d2e1f0 | 0;
    const X = new Int32Array(16);
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) X[i] = dv.getInt32(o + i * 4, true);
      let al = h0, bl = h1, cl = h2, dl = h3, el = h4, ar = h0, br = h1, cr = h2, dr = h3, er = h4, t;
      for (let j = 0; j < 80; j++) {
        t = (rol((al + f(j, bl, cl, dl) + X[RL[j]] + KL[j >> 4]) | 0, SL[j]) + el) | 0;
        al = el; el = dl; dl = rol(cl, 10); cl = bl; bl = t;
        t = (rol((ar + f(79 - j, br, cr, dr) + X[RR[j]] + KR[j >> 4]) | 0, SR[j]) + er) | 0;
        ar = er; er = dr; dr = rol(cr, 10); cr = br; br = t;
      }
      t = (h1 + cl + dr) | 0; h1 = (h2 + dl + er) | 0; h2 = (h3 + el + ar) | 0;
      h3 = (h4 + al + br) | 0; h4 = (h0 + bl + cr) | 0; h0 = t;
    }
    const out = new Uint8Array(20), ov = new DataView(out.buffer);
    [h0, h1, h2, h3, h4].forEach((v, i) => ov.setInt32(i * 4, v, true));
    return out;
  }
  const hash160 = (b) => ripemd160(sha256(b));

  // ---------- Base58Check ----------
  const A58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  function deBase58(s) {
    let n = 0n;
    for (const ch of s) {
      const i = A58.indexOf(ch);
      if (i < 0) return null;
      n = n * 58n + BigInt(i);
    }
    let h = n === 0n ? "" : n.toString(16);
    if (h.length % 2) h = "0" + h;
    let z = 0;
    while (z < s.length && s[z] === "1") z++;
    return unir(new Uint8Array(z), deHex(h));
  }
  function aBase58(b) {
    let n = aNumero(b), s = "";
    while (n > 0n) { s = A58[Number(n % 58n)] + s; n /= 58n; }
    for (const x of b) { if (x === 0) s = "1" + s; else break; }
    return s;
  }
  function deBase58Check(s) {
    const b = deBase58(s);
    if (!b || b.length < 5) return null;
    const cuerpo = b.slice(0, -4), suma = sha256(sha256(cuerpo));
    for (let i = 0; i < 4; i++) if (suma[i] !== b[b.length - 4 + i]) return null;
    return cuerpo;
  }
  const aBase58Check = (cuerpo) => aBase58(unir(cuerpo, sha256(sha256(cuerpo)).slice(0, 4)));

  // ---------- Bech32 y Bech32m ----------
  const A32 = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  const BECH32M = 0x2bc830a3;
  function polymod(v) {
    let c = 1;
    for (const x of v) {
      const t = c >>> 25;
      c = ((c & 0x1ffffff) << 5) ^ x;
      for (let i = 0; i < 5; i++) if ((t >>> i) & 1) c ^= GEN[i];
    }
    return c >>> 0;
  }
  const expandir = (hrp) => [...[...hrp].map((c) => c.charCodeAt(0) >> 5), 0, ...[...hrp].map((c) => c.charCodeAt(0) & 31)];
  function bits(datos, de, a, relleno) {
    let acc = 0, n = 0;
    const o = [], max = (1 << a) - 1, tope = (1 << (de + a - 1)) - 1;
    for (const v of datos) {
      acc = ((acc << de) | v) & tope;
      n += de;
      while (n >= a) { n -= a; o.push((acc >> n) & max); }
    }
    if (relleno) { if (n) o.push((acc << (a - n)) & max); }
    else if (n >= de || ((acc << (a - n)) & max)) return null;
    return o;
  }
  function deSegwit(s) {
    if (s !== s.toLowerCase() && s !== s.toUpperCase()) return null;
    s = s.toLowerCase();
    const p = s.lastIndexOf("1");
    if (p < 1 || p + 7 > s.length || s.length > 90) return null;
    const hrp = s.slice(0, p), d = [];
    for (const ch of s.slice(p + 1)) {
      const i = A32.indexOf(ch);
      if (i < 0) return null;
      d.push(i);
    }
    const pm = polymod(expandir(hrp).concat(d));
    const cod = pm === 1 ? "bech32" : pm === BECH32M ? "bech32m" : null;
    if (!cod) return null;
    const ver = d[0], prog = bits(d.slice(1, -6), 5, 8, false);
    if (!prog || prog.length < 2 || prog.length > 40 || ver > 16) return null;
    if (ver === 0 && (cod !== "bech32" || (prog.length !== 20 && prog.length !== 32))) return null;
    if (ver > 0 && cod !== "bech32m") return null;
    return { hrp, ver, prog: Uint8Array.from(prog) };
  }
  function aSegwit(hrp, ver, prog) {
    const d = [ver, ...bits(prog, 8, 5, true)];
    const pm = polymod(expandir(hrp).concat(d, [0, 0, 0, 0, 0, 0])) ^ (ver === 0 ? 1 : BECH32M);
    const suma = [0, 1, 2, 3, 4, 5].map((i) => (pm >>> (5 * (5 - i))) & 31);
    return hrp + "1" + [...d, ...suma].map((i) => A32[i]).join("");
  }

  // ---------- curva secp256k1 (solo operaciones con claves públicas) ----------
  const P = 2n ** 256n - 2n ** 32n - 977n;
  const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
  const G = [0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n, 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n, 1n];
  const INF = [0n, 1n, 0n];
  const mod = (a) => { const r = a % P; return r >= 0n ? r : r + P; };
  function potencia(b, e) {
    let r = 1n;
    b = mod(b);
    while (e > 0n) { if (e & 1n) r = mod(r * b); b = mod(b * b); e >>= 1n; }
    return r;
  }
  function doblar([X, Y, Z]) {
    if (Z === 0n || Y === 0n) return INF;
    const A = mod(X * X), B = mod(Y * Y), C = mod(B * B);
    const D = mod(2n * (mod((X + B) * (X + B)) - A - C)), E = mod(3n * A);
    const X3 = mod(E * E - 2n * D);
    return [X3, mod(E * (D - X3) - 8n * C), mod(2n * Y * Z)];
  }
  function sumar(p, q) {
    if (p[2] === 0n) return q;
    if (q[2] === 0n) return p;
    const [X1, Y1, Z1] = p, [X2, Y2, Z2] = q;
    const Z1Z1 = mod(Z1 * Z1), Z2Z2 = mod(Z2 * Z2);
    const U1 = mod(X1 * Z2Z2), U2 = mod(X2 * Z1Z1);
    const S1 = mod(Y1 * Z2 * Z2Z2), S2 = mod(Y2 * Z1 * Z1Z1);
    if (U1 === U2) return S1 === S2 ? doblar(p) : INF;
    const H = mod(U2 - U1), R = mod(S2 - S1), H2 = mod(H * H), H3 = mod(H * H2), V = mod(U1 * H2);
    const X3 = mod(R * R - H3 - 2n * V);
    return [X3, mod(R * (V - X3) - S1 * H3), mod(H * Z1 * Z2)];
  }
  function multiplicar(p, k) {
    let r = INF, a = p;
    while (k > 0n) { if (k & 1n) r = sumar(r, a); a = doblar(a); k >>= 1n; }
    return r;
  }
  function afin([X, Y, Z]) {
    if (Z === 0n) return null;
    const zi = potencia(Z, P - 2n), z2 = mod(zi * zi);
    return { x: mod(X * z2), y: mod(Y * z2 * zi) };
  }
  function descomprimir(b) { // clave pública comprimida (33 bytes) -> punto
    if (b.length !== 33 || (b[0] !== 2 && b[0] !== 3)) return null;
    const x = aNumero(b.slice(1));
    if (x >= P) return null;
    const y2 = mod(x * x * x + 7n);
    let y = potencia(y2, (P + 1n) / 4n);
    if (mod(y * y) !== y2) return null;
    if ((y & 1n) !== BigInt(b[0] & 1)) y = P - y;
    return { x, y };
  }
  const comprimir = (pt) => unir(Uint8Array.of(pt.y & 1n ? 3 : 2), a32bytes(pt.x));

  // ---------- claves públicas extendidas (BIP32, solo derivación pública) ----------
  const FAMILIAS = {
    "0488b21e": { familia: "xpub", tipo: null },
    "049d7cb2": { familia: "ypub", tipo: "p2sh-p2wpkh" },
    "04b24746": { familia: "zpub", tipo: "p2wpkh" },
  };
  const NO_SOPORTADAS = {
    "0295b43f": "multifirma", "02aa7ed3": "multifirma",
    "043587cf": "pruebas", "044a5262": "pruebas", "045f1cf6": "pruebas", "024289ef": "pruebas", "02575483": "pruebas",
  };
  function leerExtendida(s) {
    const b = deBase58Check(s);
    if (!b || b.length !== 78) return { error: "suma" };
    const v = hex(b.slice(0, 4));
    if (NO_SOPORTADAS[v]) return { error: NO_SOPORTADAS[v] };
    const fam = FAMILIAS[v];
    if (!fam) return { error: "desconocida" };
    const clave = b.slice(45);
    if (!descomprimir(clave)) return { error: "suma" };
    return { familia: fam.familia, tipo: fam.tipo, profundidad: b[4], cadena: b.slice(13, 45), clave };
  }
  function derivar(nodo, i) { // hijo público no endurecido
    if (i < 0 || i >= 0x80000000) throw new Error("índice fuera de rango");
    const ser = new Uint8Array(4);
    new DataView(ser.buffer).setUint32(0, i);
    const I = hmac512(nodo.cadena, unir(nodo.clave, ser));
    const il = aNumero(I.slice(0, 32));
    if (il >= N) throw new Error("clave hija inválida");
    const pt = descomprimir(nodo.clave);
    const hijo = afin(sumar(multiplicar(G, il), [pt.x, pt.y, 1n]));
    if (!hijo) throw new Error("clave hija inválida");
    return { cadena: I.slice(32), clave: comprimir(hijo) };
  }
  function etiquetado(etiqueta, msg) {
    const t = sha256(utf8(etiqueta));
    return sha256(unir(t, t, msg));
  }
  function direccionDe(clave33, tipo) {
    if (tipo === "p2pkh") return aBase58Check(unir(Uint8Array.of(0x00), hash160(clave33)));
    if (tipo === "p2wpkh") return aSegwit("bc", 0, hash160(clave33));
    if (tipo === "p2sh-p2wpkh") return aBase58Check(unir(Uint8Array.of(0x05), hash160(unir(Uint8Array.of(0x00, 0x14), hash160(clave33)))));
    if (tipo === "p2tr") { // BIP86: clave interna ajustada sin árbol de scripts
      let pt = descomprimir(clave33);
      if (pt.y & 1n) pt = { x: pt.x, y: P - pt.y };
      const t = aNumero(etiquetado("TapTweak", a32bytes(pt.x)));
      if (t >= N) throw new Error("ajuste inválido");
      const q = afin(sumar([pt.x, pt.y, 1n], multiplicar(G, t)));
      return aSegwit("bc", 1, a32bytes(q.x));
    }
    throw new Error("tipo desconocido: " + tipo);
  }

  // ---------- lectura de lo que pega el usuario ----------
  // Devuelve qué clase de secreto parece el texto, o null. La página lo usa para borrarlo al instante.
  function secreto(texto) {
    const palabras = texto.trim().split(/\s+/).filter(Boolean);
    let racha = 0;
    for (const w of palabras) {
      racha = /^[a-zA-Zñáéíóúü]{3,8}$/.test(w) ? racha + 1 : 0;
      if (racha >= 11) return "semilla";
    }
    for (const w of palabras) {
      if (/^[xyztuvYZUV]prv[1-9A-HJ-NP-Za-km-z]{90,}$/.test(w)) return "privada";
      if (/^[5KL][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(w)) return "privada";
      if (/^(0x)?[0-9a-fA-F]{64}$/.test(w)) return "hex64";
    }
    return null;
  }
  function separar(texto) {
    const vistos = new Set(), o = [];
    for (let t of texto.split(/[\s,;]+/)) {
      t = t.replace(/^bitcoin:/i, "").replace(/\?.*$/, "");
      if (!t) continue;
      const k = /^(bc1|tb1|bcrt1)/i.test(t) ? t.toLowerCase() : t;
      if (!vistos.has(k)) { vistos.add(k); o.push(k); }
    }
    return o;
  }
  // tipo: p2pkh | p2sh | p2wpkh | p2wsh | p2tr | p2pk
  function clasificar(e) {
    if (/^[xyztuvYZUV]pub[1-9A-HJ-NP-Za-km-z]{50,}$/.test(e)) {
      const x = leerExtendida(e);
      return x.error ? { clase: "invalida", motivo: "extendida-" + x.error } : { clase: "extendida", extendida: x };
    }
    if (/^(0[23][0-9a-fA-F]{64}|04[0-9a-fA-F]{128})$/.test(e)) return { clase: "direccion", tipo: "p2pk", red: "principal", consultable: false };
    if (/^(bc1|tb1|bcrt1)/i.test(e)) {
      const s = deSegwit(e);
      if (!s) return { clase: "invalida", motivo: "suma" };
      if (s.hrp !== "bc") return { clase: "invalida", motivo: "pruebas" };
      const l = s.prog.length;
      const tipo = s.ver === 0 ? (l === 20 ? "p2wpkh" : "p2wsh") : s.ver === 1 && l === 32 ? "p2tr" : null;
      return tipo ? { clase: "direccion", tipo, red: "principal", consultable: true } : { clase: "invalida", motivo: "futura" };
    }
    if (/^[1-9A-HJ-NP-Za-km-z]{25,36}$/.test(e)) {
      const b = deBase58Check(e);
      if (!b || b.length !== 21) return { clase: "invalida", motivo: "suma" };
      if (b[0] === 0x00) return { clase: "direccion", tipo: "p2pkh", red: "principal", consultable: true };
      if (b[0] === 0x05) return { clase: "direccion", tipo: "p2sh", red: "principal", consultable: true };
      if (b[0] === 0x6f || b[0] === 0xc4) return { clase: "invalida", motivo: "pruebas" };
      return { clase: "invalida", motivo: "otra-moneda" };
    }
    return { clase: "invalida", motivo: "formato" };
  }

  // ---------- veredicto ----------
  // est: null (sin consultar) o { recibidoN, gastadoN, saldo } en satoshis.
  // nivel: vista (clave pública publicada y con saldo) | oculta | depende | vacia | nueva
  const claveEnLaSalida = (tipo) => tipo === "p2tr" || tipo === "p2pk";
  function veredicto(tipo, est) {
    const directa = claveEnLaSalida(tipo);
    if (!est) return directa ? { nivel: "vista", causa: "tipo" } : { nivel: "depende" };
    if (est.saldo > 0) {
      if (directa) return { nivel: "vista", causa: "tipo" };
      return est.gastadoN > 0 ? { nivel: "vista", causa: "reuso" } : { nivel: "oculta" };
    }
    if (est.recibidoN === 0) return { nivel: "nueva" };
    return { nivel: "vacia", publicada: directa || est.gastadoN > 0 };
  }

  return {
    hex, deHex, sha256, sha512, hmac512, ripemd160, hash160,
    deBase58Check, aBase58Check, deSegwit, aSegwit,
    leerExtendida, derivar, direccionDe,
    secreto, separar, clasificar, veredicto, claveEnLaSalida,
  };
})();
if (typeof module !== "undefined") module.exports = Nucleo;

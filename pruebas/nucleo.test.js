// Pruebas del núcleo contra vectores públicos. Correr: node pruebas/nucleo.test.js
const crypto = require("crypto");
const N = require("../src/nucleo.js");

let ok = 0, mal = 0;
function igual(nombre, a, b) {
  if (JSON.stringify(a) === JSON.stringify(b)) ok++;
  else { mal++; console.log(`FALLA  ${nombre}\n   obtuve:   ${JSON.stringify(a)}\n   esperaba: ${JSON.stringify(b)}`); }
}
const bytes = (s) => new TextEncoder().encode(s);

// --- hashes contra la implementación de Node, con largos que cruzan los bordes de bloque
for (const l of [0, 1, 3, 55, 56, 57, 63, 64, 65, 111, 112, 113, 119, 120, 127, 128, 129, 200, 1000]) {
  const m = Uint8Array.from({ length: l }, (_, i) => (i * 131 + 7) & 255);
  igual(`sha256 largo ${l}`, N.hex(N.sha256(m)), crypto.createHash("sha256").update(m).digest("hex"));
  igual(`sha512 largo ${l}`, N.hex(N.sha512(m)), crypto.createHash("sha512").update(m).digest("hex"));
  const k = Uint8Array.from({ length: (l % 150) + 1 }, (_, i) => (i * 17 + 3) & 255);
  igual(`hmac512 largo ${l}`, N.hex(N.hmac512(k, m)), crypto.createHmac("sha512", k).update(m).digest("hex"));
}
// RIPEMD-160: vectores de la publicación original
igual("ripemd vacío", N.hex(N.ripemd160(bytes(""))), "9c1185a5c5e9fc54612808977ee8f548b2258d31");
igual("ripemd abc", N.hex(N.ripemd160(bytes("abc"))), "8eb208f7e05d987a9b044a8e98c6b087f15a0bfc");
igual("ripemd message digest", N.hex(N.ripemd160(bytes("message digest"))), "5d0689ef49d2fae572b881b123a85ffa21595f36");
igual("ripemd alfabeto", N.hex(N.ripemd160(bytes("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"))), "12a053384a9c0c88e405a06c27dcf49ada62eb2b");
igual("ripemd 80 dígitos", N.hex(N.ripemd160(bytes("1234567890".repeat(8)))), "9b752e45573d4b39f4dbd3323cab82bf63326bfb");
try {
  for (const l of [0, 55, 56, 64, 119, 120, 300]) {
    const m = Uint8Array.from({ length: l }, (_, i) => (i * 29 + 1) & 255);
    igual(`ripemd largo ${l}`, N.hex(N.ripemd160(m)), crypto.createHash("ripemd160").update(m).digest("hex"));
  }
} catch (e) { console.log("(este Node no trae ripemd160; quedan los vectores fijos)"); }

// --- direcciones
const casos = [
  ["1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "p2pkh"],
  ["3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy", "p2sh"],
  ["bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "p2wpkh"],
  ["BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4", "p2wpkh"],
  ["bc1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3qccfmv3", "p2wsh"],
  ["bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0", "p2tr"],
  ["0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798", "p2pk"],
];
for (const [d, t] of casos) igual(`tipo de ${d.slice(0, 12)}`, N.clasificar(N.separar(d)[0]).tipo, t);
const malas = [
  ["1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb", "suma"],                       // último carácter cambiado
  ["bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx", "suma"],
  ["bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqh2y7hd", "suma"], // taproot con suma bech32 (BIP350: inválida)
  ["tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", "pruebas"],
  ["mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn", "pruebas"],
  ["bc1pw508d6qejxtdg4y5r3zarvary0c5xw7kw508d6qejxtdg4y5r3zarvary0c5xw7kt5nd6y", "futura"], // v1 de 40 bytes
  ["LM2WMpR1Rp6j3Sa59cMXMs1SPzj9eXpGc1", "otra-moneda"],                 // Litecoin
  ["hola", "formato"],
];
for (const [d, m] of malas) igual(`inválida ${d.slice(0, 12)}`, N.clasificar(d).motivo, m);
igual("separa y quita duplicados", N.separar("bitcoin:BC1QW508D6QEJXTDG4Y5R3ZARVARY0C5XW7KV8F3T4?amount=1, bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4\n1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"),
  ["bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4", "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa"]);

// --- codificación ida y vuelta
const g = N.deHex("0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"); // clave pública del punto G
igual("p2pkh de G", N.direccionDe(g, "p2pkh"), "1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH");
igual("p2wpkh de G (BIP173)", N.direccionDe(g, "p2wpkh"), "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4");

// --- derivación: vectores de los BIP 84, 49, 44 y 86 (frase de prueba pública "abandon ... about")
const deriva = (x, rama, i, tipo) => {
  const nodo = N.clasificar(x).extendida;
  return N.direccionDe(N.derivar(N.derivar(nodo, rama), i).clave, tipo || nodo.tipo);
};
const zpub = "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";
igual("BIP84 familia", N.clasificar(zpub).extendida.familia, "zpub");
igual("BIP84 recepción 0", deriva(zpub, 0, 0), "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu");
igual("BIP84 recepción 1", deriva(zpub, 0, 1), "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g");
igual("BIP84 vuelto 0", deriva(zpub, 1, 0), "bc1q8c6fshw2dlwun7ekn9qwf37cu2rn755upcp6el");
const xpub86 = "xpub6BgBgsespWvERF3LHQu6CnqdvfEvtMcQjYrcRzx53QJjSxarj2afYWcLteoGVky7D3UKDP9QyrLprQ3VCECoY49yfdDEHGCtMMj92pReUsQ";
igual("BIP86 recepción 0", deriva(xpub86, 0, 0, "p2tr"), "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr");
igual("BIP86 recepción 1", deriva(xpub86, 0, 1, "p2tr"), "bc1p4qhjn9zdvkux4e44uhx8tc55attvtyu358kutcqkudyccelu0was9fqzwh");
igual("BIP86 vuelto 0", deriva(xpub86, 1, 0, "p2tr"), "bc1p3qkhfews2uk44qtvauqyr2ttdsw7svhkl9nkm9s9c3x4ax5h60wqwruhk7");
const xpub44 = "xpub6BosfCnifzxcFwrSzQiqu2DBVTshkCXacvNsWGYJVVhhawA7d4R5WSWGFNbi8Aw6ZRc1brxMyWMzG3DSSSSoekkudhUd9yLb6qx39T9nMdj";
igual("BIP44 recepción 0", deriva(xpub44, 0, 0, "p2pkh"), "1LqBGSKuX5yYUonjxT5qGfpUsXKYYWeabA");
igual("BIP44 recepción 1", deriva(xpub44, 0, 1, "p2pkh"), "1Ak8PffB2meyfYnbXZR9EGfLfFZVpzJvQP");
igual("BIP44 vuelto 0", deriva(xpub44, 1, 0, "p2pkh"), "1J3J6EvPrv8q6AC3VCjWV45Uf3nssNMRtH");
const ypub = "ypub6Ww3ibxVfGzLrAH1PNcjyAWenMTbbAosGNB6VvmSEgytSER9azLDWCxoJwW7Ke7icmizBMXrzBx9979FfaHxHcrArf3zbeJJJUZPf663zsP";
igual("BIP49 recepción 0", deriva(ypub, 0, 0), "37VucYSaXLCAsxYyAPfbSi9eh4iEcbShgf");
igual("clave extendida alterada", N.clasificar(zpub.slice(0, -1) + "t").motivo, "extendida-suma");
igual("clave de red de pruebas", N.clasificar("tpubD6NzVbkrYhZ4XgiXtGrdW5XDAPFCL9h7we1vwNCpn8tGbBcgfVYjXyhWo4E1xkh56hjod1RhGjxbaTLV3X4FyWuejifB9jusQ46QzG87VKp").motivo, "extendida-pruebas");

// --- secretos: la página debe reconocerlos para borrarlos
igual("frase semilla", N.secreto("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"), "semilla");
igual("clave privada WIF", N.secreto("5HueCGU8rMjxEXxiPuD5BDku4MkFqeZyd4dZ1jvhTVqvbTLvyTJ"), "privada");
igual("clave privada extendida", N.secreto("xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi"), "privada");
igual("64 hexadecimales", N.secreto("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"), "hex64");
igual("direcciones no son secreto", N.secreto(casos.map((c) => c[0]).join("\n") + "\n" + zpub), null);
igual("texto corto no es secreto", N.secreto("mis direcciones de la billetera fría"), null);

// --- veredictos
const v = (t, e) => N.veredicto(t, e);
igual("hash sin consultar", v("p2wpkh", null), { nivel: "depende" });
igual("taproot sin consultar", v("p2tr", null), { nivel: "vista", causa: "tipo" });
igual("recibió y nunca gastó", v("p2wpkh", { recibidoN: 2, gastadoN: 0, saldo: 5000 }), { nivel: "oculta" });
igual("gastó y le queda saldo", v("p2pkh", { recibidoN: 3, gastadoN: 1, saldo: 5000 }), { nivel: "vista", causa: "reuso" });
igual("taproot con saldo", v("p2tr", { recibidoN: 1, gastadoN: 0, saldo: 1 }), { nivel: "vista", causa: "tipo" });
igual("gastó todo", v("p2sh", { recibidoN: 1, gastadoN: 1, saldo: 0 }), { nivel: "vacia", publicada: true });
igual("sin movimientos", v("p2wsh", { recibidoN: 0, gastadoN: 0, saldo: 0 }), { nivel: "nueva" });

console.log(`${ok} correctas, ${mal} fallas`);
process.exit(mal ? 1 : 0);

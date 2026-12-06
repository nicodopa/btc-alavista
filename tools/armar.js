// Arma index.html: un solo archivo con el estilo, las fuentes y el programa adentro.
// Uso: node tools/armar.js
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const raiz = path.join(__dirname, "..");
const leer = (f) => fs.readFileSync(path.join(raiz, f));
const sha = (s) => "sha256-" + crypto.createHash("sha256").update(s).digest("base64");

const estilo = leer("src/estilo.css").toString()
  .replace("{{UNBOUNDED}}", leer("src/fonts/unbounded-latin-wght-normal.woff2").toString("base64"))
  .replace("{{MANROPE}}", leer("src/fonts/manrope-latin-wght-normal.woff2").toString("base64"));
const script = leer("src/nucleo.js").toString() + "\n" + leer("src/app.js").toString();
if (/<\/script/i.test(script) || /<\/style/i.test(estilo)) throw new Error("el código no puede contener etiquetas de cierre");

const html = leer("src/pagina.html").toString()
  .replace("{{HASH_SCRIPT}}", sha(script))
  .replace("{{HASH_ESTILO}}", sha(estilo))
  .replace("{{ESTILO}}", () => estilo)
  .replace("{{SCRIPT}}", () => script);
fs.writeFileSync(path.join(raiz, "index.html"), html);
console.log(`index.html listo: ${(html.length / 1024).toFixed(0)} KB`);

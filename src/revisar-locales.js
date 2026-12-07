// Compara las tiendas de config/tiendas.json con los locales que trae el servidor central
// (usa el caché data/central.json, no consulta la base). Uso: node src/revisar-locales.js
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const leer = (f) => JSON.parse(fs.readFileSync(path.join(raiz, f), 'utf8'));
const clp = (n) => '$' + Math.round(n).toLocaleString('es-CL');

const tiendas = leer('config/tiendas.json');
const central = leer('data/central.json');
console.log(`Caché central del ${central.fecha} (actualizado ${central.actualizado})\n`);

const clave = (c, l) => `${c}|${String(l).trim()}`;
const porTienda = new Map(tiendas.map((t) => [clave(t.central, t.id), t]));

// 1) Locales del central sin tienda registrada (su venta no se muestra)
const sinTienda = Object.entries(central.porLocal).filter(([k]) => !porTienda.has(k));
console.log(`== Locales en el servidor central SIN tienda en tiendas.json: ${sinTienda.length}`);
for (const [k, v] of sinTienda) console.log(`  ${k.padEnd(25)} mes hasta ayer ${clp(v.mesHastaAyer)} · año ant. ${clp(v.diaAA)}`);

// 2) Tiendas registradas pero inactivas (no se cuentan en el portal)
const inactivas = tiendas.filter((t) => t.activa === false);
console.log(`\n== Tiendas con "activa": false: ${inactivas.length}`);
for (const t of inactivas) {
  const v = central.porLocal[clave(t.central, t.id)];
  console.log(`  ${t.id} ${t.nombre} (central ${t.central})${v ? ' · en el central: mes ' + clp(v.mesHastaAyer) : ''}`);
}

// 3) Tiendas activas que el central no trae (id distinto, sin "central" o sin ventas en el mes)
const noEnCentral = tiendas.filter((t) => t.activa !== false && !central.porLocal[clave(t.central, t.id)]);
console.log(`\n== Tiendas activas que NO aparecen en el central: ${noEnCentral.length}`);
for (const t of noEnCentral) console.log(`  ${t.id} ${t.nombre} (central: ${t.central || 'SIN CAMPO central'})`);

// Conteo por servidor central
console.log('\n== Resumen por central');
for (const c of [...new Set(Object.keys(central.porLocal).map((k) => k.split('|')[0]))]) {
  const enCentral = Object.keys(central.porLocal).filter((k) => k.startsWith(c + '|')).length;
  const activas = tiendas.filter((t) => t.activa !== false && t.central === c).length;
  console.log(`  ${c}: ${enCentral} locales en el central · ${activas} tiendas activas en tiendas.json`);
}

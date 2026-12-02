const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const { config, cargarTiendas, cargarCentrales } = require('./config');

/*
 * Datos históricos desde los servidores centrales (dbo.emitidos consolidado):
 *  - Venta del mes desde el día 1 hasta AYER, por local.
 *  - Venta del mismo día del año anterior (día completo), por local.
 * El servidor central es lento, así que se consulta una vez al día y se guarda.
 * La venta del mes que muestra la página = mes hasta ayer (central) + venta de hoy (tiendas).
 */

const ARCHIVO = path.join(__dirname, '..', 'data',
  process.argv.includes('--demo') ? 'central-demo.json' : 'central.json');
const REINTENTO_MS = 30 * 60 * 1000; // si falla o cambia el día, se reintenta cada 30 min

let estado = { fecha: null, actualizado: null, enCurso: false, fechaAA: null, porLocal: {}, errores: [] };
try {
  if (fs.existsSync(ARCHIVO)) estado = { ...JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')), enCurso: false };
} catch { /* caché dañado: se ignora */ }

const fechaLocal = (d) => d.toLocaleDateString('sv-SE'); // AAAA-MM-DD en hora local
const sinGuiones = (iso) => iso.replace(/-/g, ''); // AAAAMMDD, formato seguro para DATETIME

function fechas(hoy = new Date()) {
  const base = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const inicioMes = new Date(base.getFullYear(), base.getMonth(), 1);
  let aa;
  if (config.aaModo === 'dia_semana') {
    aa = new Date(base); aa.setDate(aa.getDate() - 364); // mismo día de la semana
  } else {
    aa = new Date(base.getFullYear() - 1, base.getMonth(), base.getDate());
    if (aa.getMonth() !== base.getMonth()) aa = new Date(base.getFullYear() - 1, base.getMonth() + 1, 0); // 29-feb
  }
  return { hoy: fechaLocal(base), inicioMes: fechaLocal(inicioMes), aa: fechaLocal(aa) };
}

function construirConsultaCentral() {
  const { tablaCentral, colFecha, colTotal, colLocal, filtroExtra } = config;
  const extra = filtroExtra ? `AND (${filtroExtra})` : '';
  return `
SET NOCOUNT ON;
DECLARE @hoy DATETIME = CAST(@pHoy AS DATETIME);
DECLARE @inicioMes DATETIME = CAST(@pInicioMes AS DATETIME);
DECLARE @aa DATETIME = CAST(@pAA AS DATETIME);
DECLARE @aaSig DATETIME = DATEADD(DAY, 1, @aa);

SELECT CAST(${colLocal} AS VARCHAR(20)) AS local, 'mes' AS tipo, ISNULL(SUM(${colTotal}), 0) AS total
FROM ${tablaCentral} WITH (NOLOCK)
WHERE ${colFecha} >= @inicioMes AND ${colFecha} < @hoy ${extra}
GROUP BY ${colLocal}
UNION ALL
SELECT CAST(${colLocal} AS VARCHAR(20)), 'aa', ISNULL(SUM(${colTotal}), 0)
FROM ${tablaCentral} WITH (NOLOCK)
WHERE ${colFecha} >= @aa AND ${colFecha} < @aaSig ${extra}
GROUP BY ${colLocal};
`;
}

async function consultarCentral(central, f) {
  const pool = new sql.ConnectionPool({
    server: central.host,
    port: central.instancia ? undefined : Number(central.puerto || 1433),
    database: central.base,
    user: central.usuario,
    password: central.clave,
    connectionTimeout: 30000,
    requestTimeout: config.centralTimeoutMs,
    pool: { max: 1, min: 0 },
    options: { encrypt: !!central.encriptar, trustServerCertificate: true, instanceName: central.instancia || undefined, appName: 'ventas-tiendas', useUTC: false },
  });
  try {
    await pool.connect();
    const res = await pool.request()
      .input('pHoy', sql.VarChar(8), sinGuiones(f.hoy))
      .input('pInicioMes', sql.VarChar(8), sinGuiones(f.inicioMes))
      .input('pAA', sql.VarChar(8), sinGuiones(f.aa))
      .query(construirConsultaCentral());
    return res.recordset;
  } finally {
    pool.close().catch(() => {});
  }
}

// Clave para unir tienda y central: el código de local se repite entre servidores
const clave = (central, local) => `${central}|${String(local).trim()}`;

async function recolectarCentral({ consultar = consultarCentral, centrales: lista } = {}) {
  if (estado.enCurso) return;
  const centrales = lista || cargarCentrales();
  if (!centrales.length) return;
  estado.enCurso = true;
  const f = fechas();
  const porLocal = {};
  const errores = [];
  for (const c of centrales) { // de a uno, para no cargar los servidores centrales
    const inicio = Date.now();
    try {
      const filas = await consultar(c, f);
      for (const r of filas) {
        const k = clave(c.id, r.local);
        porLocal[k] = porLocal[k] || { mesHastaAyer: 0, diaAA: 0 };
        if (r.tipo === 'mes') porLocal[k].mesHastaAyer += Number(r.total) || 0;
        else porLocal[k].diaAA += Number(r.total) || 0;
      }
      console.log(`[central ${c.id}] ${filas.length} filas en ${Math.round((Date.now() - inicio) / 1000)} s`);
    } catch (err) {
      errores.push({ central: c.id, error: err.message });
      console.error(`[central ${c.id}] Error:`, err.message);
    }
  }
  const algunoOk = errores.length < centrales.length;
  if (algunoOk) {
    estado = { fecha: f.hoy, actualizado: new Date().toISOString(), enCurso: false, fechaAA: f.aa, aaModo: config.aaModo, porLocal, errores };
    fs.mkdirSync(path.dirname(ARCHIVO), { recursive: true });
    fs.writeFileSync(ARCHIVO, JSON.stringify(estado, null, 2));
  } else {
    estado = { ...estado, enCurso: false, errores };
  }
}

// Ejecuta al iniciar y luego revisa cada 30 min si hay que actualizar (cambió el día o hubo errores)
function programarCentral(opciones) {
  const revisar = () => {
    const hoy = fechas().hoy;
    if (estado.fecha !== hoy || estado.errores?.length) recolectarCentral(opciones);
  };
  revisar();
  setInterval(revisar, REINTENTO_MS);
}

// Datos centrales de una tienda (solo si corresponden a hoy)
function centralDeTienda(tienda) {
  if (!tienda.central || estado.fecha !== fechas().hoy) return null;
  return estado.porLocal[clave(tienda.central, tienda.id)] || { mesHastaAyer: 0, diaAA: 0 };
}

function resumenCentral() {
  const { porLocal, ...resto } = estado;
  return { ...resto, vigente: estado.fecha === fechas().hoy };
}

module.exports = { programarCentral, centralDeTienda, resumenCentral, construirConsultaCentral, fechas, recolectarCentral, clave, sinGuiones };

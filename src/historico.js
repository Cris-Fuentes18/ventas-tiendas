const sql = require('mssql');
const { config, cargarTiendas, cargarCentrales } = require('./config');
const { CANALES, CANAL_RESTO } = require('./consulta');
const { fechas, clave, sinGuiones } = require('./central');

/*
 * Ventas de un día anterior, desde los servidores centrales (dbo.emitidos consolidado).
 * Para días pasados se usa la fecha calendario (igual que el mes y el año anterior);
 * la lógica de "Z actual por PC" aplica solo a la venta en vivo de hoy.
 * Por cada servidor central se ejecuta UNA consulta con dos resultados:
 *   1. Venta del día elegido por local, con detalle por canal (mesa).
 *   2. Venta del mes antes de ese día y venta del mismo día del año anterior, por local.
 * Los resultados se guardan en memoria: un día pasado no cambia.
 */

const CACHE_MS = 60 * 60 * 1000; // 1 hora
const cache = new Map(); // fecha -> { promesa, hora }

function construirConsultaDia() {
  const { tablaCentral, colFecha, colTotal, colLocal, colHora, colMesa, filtroExtra } = config;
  const extra = filtroExtra ? `AND (${filtroExtra})` : '';
  const ultima = colHora ? `MAX(LTRIM(RTRIM(${colHora})))` : `MAX(${colFecha})`;
  const porCanal = colMesa ? CANALES.map((c) => `,
  SUM(CASE WHEN ${colMesa} BETWEEN ${Number(c.desde)} AND ${Number(c.hasta)} THEN 1 ELSE 0 END) AS documentos_${c.clave},
  ISNULL(SUM(CASE WHEN ${colMesa} BETWEEN ${Number(c.desde)} AND ${Number(c.hasta)} THEN ${colTotal} ELSE 0 END), 0) AS total_${c.clave}`).join('') : '';

  return `
SET NOCOUNT ON;
DECLARE @dia DATETIME = CAST(@pDia AS DATETIME);
DECLARE @diaSig DATETIME = DATEADD(DAY, 1, @dia);
DECLARE @inicioMes DATETIME = CAST(@pInicioMes AS DATETIME);
DECLARE @aa DATETIME = CAST(@pAA AS DATETIME);
DECLARE @aaSig DATETIME = DATEADD(DAY, 1, @aa);

-- 1) Día elegido, por local y canal
SELECT CAST(${colLocal} AS VARCHAR(20)) AS local, COUNT(*) AS documentos,
  ISNULL(SUM(${colTotal}), 0) AS total, ${ultima} AS ultimaVenta${porCanal}
FROM ${tablaCentral} WITH (NOLOCK)
WHERE ${colFecha} >= @dia AND ${colFecha} < @diaSig ${extra}
GROUP BY ${colLocal};

-- 2) Mes antes del día elegido y mismo día del año anterior, por local
SELECT CAST(${colLocal} AS VARCHAR(20)) AS local, 'mes' AS tipo, ISNULL(SUM(${colTotal}), 0) AS total
FROM ${tablaCentral} WITH (NOLOCK)
WHERE ${colFecha} >= @inicioMes AND ${colFecha} < @dia ${extra}
GROUP BY ${colLocal}
UNION ALL
SELECT CAST(${colLocal} AS VARCHAR(20)), 'aa', ISNULL(SUM(${colTotal}), 0)
FROM ${tablaCentral} WITH (NOLOCK)
WHERE ${colFecha} >= @aa AND ${colFecha} < @aaSig ${extra}
GROUP BY ${colLocal};
`;
}

async function consultarCentralDia(central, f) {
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
      .input('pDia', sql.VarChar(8), sinGuiones(f.hoy))
      .input('pInicioMes', sql.VarChar(8), sinGuiones(f.inicioMes))
      .input('pAA', sql.VarChar(8), sinGuiones(f.aa))
      .query(construirConsultaDia());
    const [dia = [], otros = []] = res.recordsets;
    return { dia, otros };
  } finally {
    pool.close().catch(() => {});
  }
}

// Valida AAAA-MM-DD y que sea un día anterior a hoy
function validarFecha(texto) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto || '')) return null;
  const [a, m, d] = texto.split('-').map(Number);
  const fecha = new Date(a, m - 1, d);
  if (fecha.getFullYear() !== a || fecha.getMonth() !== m - 1 || fecha.getDate() !== d) return null;
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  return fecha < hoy ? fecha : null;
}

async function calcularDia(fecha, { consultar = consultarCentralDia, centrales: listaC, tiendas: listaT } = {}) {
  const f = fechas(fecha); // f.hoy = día elegido; f.inicioMes y f.aa calculados respecto de ese día
  const centrales = listaC || cargarCentrales();
  const tiendas = listaT || cargarTiendas();
  if (!centrales.length) throw new Error('No hay servidores centrales configurados (config/centrales.json)');
  const porLocal = {};
  const errores = {};
  const inicio = Date.now();

  for (const c of centrales) { // de a uno, para no cargar los servidores centrales
    try {
      const { dia, otros } = await consultar(c, f);
      for (const r of dia) {
        const k = clave(c.id, r.local);
        const total = Number(r.total) || 0;
        const documentos = Number(r.documentos) || 0;
        const reg = (porLocal[k] = porLocal[k] || { mesHastaAyer: 0, diaAA: 0 });
        reg.totalDia = total;
        reg.documentosDia = documentos;
        reg.ultimaVenta = r.ultimaVenta instanceof Date ? r.ultimaVenta.toISOString() : (r.ultimaVenta || null);
        if (r.total_delivery !== undefined) {
          reg.canales = {};
          let tOtros = 0, dOtros = 0;
          for (const ca of CANALES) {
            const t = Number(r[`total_${ca.clave}`]) || 0, n = Number(r[`documentos_${ca.clave}`]) || 0;
            reg.canales[ca.clave] = { total: t, documentos: n };
            tOtros += t; dOtros += n;
          }
          reg.canales[CANAL_RESTO] = { total: total - tOtros, documentos: documentos - dOtros };
        }
      }
      for (const r of otros) {
        const k = clave(c.id, r.local);
        const reg = (porLocal[k] = porLocal[k] || { mesHastaAyer: 0, diaAA: 0 });
        if (r.tipo === 'mes') reg.mesHastaAyer += Number(r.total) || 0;
        else reg.diaAA += Number(r.total) || 0;
      }
    } catch (err) {
      errores[c.id] = err.message;
      console.error(`[histórico ${f.hoy} · ${c.id}] Error:`, err.message);
    }
  }
  console.log(`[histórico ${f.hoy}] listo en ${Math.round((Date.now() - inicio) / 1000)} s`);

  if (Object.keys(errores).length === centrales.length) {
    throw new Error('No se pudo consultar ningún servidor central: ' + Object.values(errores).join(' | '));
  }

  const conCanales = !!config.colMesa || Object.values(porLocal).some((r) => r.canales);
  const canalesVacios = () => Object.fromEntries([...CANALES.map((c) => c.clave), CANAL_RESTO].map((c) => [c, { total: 0, documentos: 0 }]));
  const resultado = tiendas.map((t) => {
    const base = { id: t.id, nombre: t.nombre, host: t.host, central: t.central };
    if (!t.central) return { ...base, ok: false, error: 'La tienda no tiene servidor central asignado' };
    if (errores[t.central]) return { ...base, ok: false, error: errores[t.central] };
    // Una tienda sin filas ese día vendió $0
    const reg = { totalDia: 0, documentosDia: 0, ultimaVenta: null, mesHastaAyer: 0, diaAA: 0, ...porLocal[clave(t.central, t.id)] };
    if (conCanales && !reg.canales) reg.canales = canalesVacios();
    return { ...base, ok: true, ...reg };
  });

  return {
    modo: 'historico',
    fecha: f.hoy,
    actualizado: new Date().toISOString(),
    enCurso: false,
    tiendas: resultado,
    central: { vigente: true, fechaAA: f.aa, aaModo: config.aaModo },
  };
}

// Devuelve el día desde la memoria si se consultó hace menos de 1 hora (y evita consultas duplicadas)
function ventasDeDia(fechaTexto, opciones) {
  const fecha = validarFecha(fechaTexto);
  if (!fecha) return Promise.reject(Object.assign(new Error('Fecha inválida: debe ser un día anterior a hoy (AAAA-MM-DD)'), { status: 400 }));
  const guardado = cache.get(fechaTexto);
  if (guardado && Date.now() - guardado.hora < CACHE_MS) return guardado.promesa;
  const promesa = calcularDia(fecha, opciones);
  cache.set(fechaTexto, { promesa, hora: Date.now() });
  promesa.catch(() => cache.delete(fechaTexto)); // los errores no se guardan
  return promesa;
}

module.exports = { ventasDeDia, construirConsultaDia, validarFecha };

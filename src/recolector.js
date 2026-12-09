const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const { config, cargarTiendas } = require('./config');
const { construirConsulta, resumir } = require('./consulta');

const ARCHIVO_CACHE = path.join(__dirname, '..', 'data',
  process.argv.includes('--demo') ? 'ultimo-demo.json' : 'ultimo.json');

let estado = { actualizado: null, enCurso: false, tiendas: [] };

// Recupera el último resultado guardado, para que la página muestre algo al reiniciar
try {
  if (fs.existsSync(ARCHIVO_CACHE)) estado = { ...JSON.parse(fs.readFileSync(ARCHIVO_CACHE, 'utf8')), enCurso: false };
} catch { /* se ignora un caché dañado */ }

async function consultarTienda(tienda) {
  const inicio = Date.now();
  const pool = new sql.ConnectionPool({
    server: tienda.host,
    port: tienda.instancia ? undefined : Number(tienda.puerto || config.sql.puerto),
    database: tienda.base || config.sql.base,
    user: tienda.usuario || config.sql.usuario,
    password: tienda.clave || config.sql.clave,
    connectionTimeout: config.timeoutMs,
    requestTimeout: config.timeoutMs,
    pool: { max: 1, min: 0 },
    options: {
      encrypt: config.sql.encriptar,
      trustServerCertificate: true,
      instanceName: tienda.instancia || undefined,
      appName: 'ventas-tiendas',
      useUTC: false, // las fechas de la tienda son hora local de Chile
    },
  });
  try {
    await pool.connect();
    const res = await pool.request().query(construirConsulta());
    const [filas, filasInfo] = res.recordsets;
    return {
      id: tienda.id, nombre: tienda.nombre, host: tienda.host, central: tienda.central, ok: true,
      ...resumir(filas || [], filasInfo?.[0]),
      consultado: new Date().toISOString(),
      ms: Date.now() - inicio,
    };
  } catch (err) {
    return {
      id: tienda.id, nombre: tienda.nombre, host: tienda.host, central: tienda.central, ok: false,
      error: err.message,
      consultado: new Date().toISOString(),
      ms: Date.now() - inicio,
    };
  } finally {
    pool.close().catch(() => {});
  }
}

// Ejecuta tareas con un máximo de N en paralelo
async function enParalelo(items, n, fn) {
  const resultados = new Array(items.length);
  let i = 0;
  const trabajadores = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      resultados[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(trabajadores);
  return resultados;
}

async function recolectar({ consultar = consultarTienda, tiendas: lista } = {}) {
  if (estado.enCurso) return;
  estado.enCurso = true;
  try {
    const tiendas = lista || cargarTiendas();
    // Se usa el host como clave porque hay códigos de local repetidos entre marcas
    const anteriores = new Map(estado.tiendas.map((t) => [t.host, t]));
    // Avance de la consulta, para que la página muestre "x de y tiendas"
    estado.progreso = { hechas: 0, total: tiendas.length };
    const resultados = await enParalelo(tiendas, config.concurrencia, async (t) => {
      const r = await consultar(t);
      estado.progreso.hechas++;
      return r;
    });

    // Si una tienda falla, se mantiene su último dato bueno de HOY marcado como desactualizado
    const hoy = new Date().toLocaleDateString('sv-SE'); // AAAA-MM-DD
    const tiendasFinal = resultados.map((r) => {
      if (r.ok) return r;
      const prev = anteriores.get(r.host);
      return prev && prev.totalDia !== undefined && prev.fecha === hoy
        ? { ...prev, ok: false, error: r.error, consultado: r.consultado, desactualizado: true,
            consultadoOk: prev.consultadoOk || prev.consultado }
        : r;
    });

    estado = { actualizado: new Date().toISOString(), enCurso: false, tiendas: tiendasFinal };
    fs.mkdirSync(path.dirname(ARCHIVO_CACHE), { recursive: true });
    fs.writeFileSync(ARCHIVO_CACHE, JSON.stringify(estado, null, 2));

    const errores = tiendasFinal.filter((t) => !t.ok).length;
    console.log(`[${new Date().toLocaleString('es-CL')}] Recolección lista: ${tiendasFinal.length} tiendas, ${errores} con error`);
  } catch (err) {
    console.error('Error en la recolección:', err.message);
  } finally {
    estado.enCurso = false;
    delete estado.progreso;
  }
}

function obtenerEstado() {
  return estado;
}

module.exports = { recolectar, obtenerEstado };

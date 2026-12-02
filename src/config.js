const fs = require('fs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const env = (k, def) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : def);

// Los nombres de tabla/columna se insertan en el SQL, así que se validan
const IDENTIFICADOR = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;
function identificador(nombre, clave) {
  if (!IDENTIFICADOR.test(nombre)) {
    throw new Error(`Valor inválido en ${clave}: "${nombre}". Solo letras, números, "_" y un punto (esquema.tabla).`);
  }
  return nombre.split('.').map((p) => `[${p}]`).join('.');
}

const config = {
  puerto: Number(env('PUERTO', 3000)),
  usuarioApp: env('APP_USUARIO', ''),
  claveApp: env('APP_CLAVE', ''),
  intervaloMs: Number(env('INTERVALO_MINUTOS', 5)) * 60 * 1000,
  concurrencia: Number(env('CONCURRENCIA', 10)),
  timeoutMs: Number(env('TIMEOUT_SEGUNDOS', 15)) * 1000,
  sql: {
    usuario: env('SQL_USUARIO', ''),
    clave: env('SQL_CLAVE', ''),
    base: env('SQL_BASE', ''),
    puerto: Number(env('SQL_PUERTO', 1433)),
    encriptar: env('SQL_ENCRIPTAR', 'false') === 'true',
  },
  tabla: identificador(env('TABLA_VENTAS', 'dbo.emitidos'), 'TABLA_VENTAS'),
  colFecha: identificador(env('COL_FECHA', 'fecha'), 'COL_FECHA'),
  colTotal: identificador(env('COL_TOTAL', 'total'), 'COL_TOTAL'),
  colZ: identificador(env('COL_Z', 'caja'), 'COL_Z'),
  // Opcionales: dejar vacío si la tabla no tiene esas columnas
  colPc: env('COL_PC', '') ? identificador(env('COL_PC'), 'COL_PC') : '',
  colHora: env('COL_HORA', '') ? identificador(env('COL_HORA'), 'COL_HORA') : '',
  colMesa: env('COL_MESA', '') ? identificador(env('COL_MESA'), 'COL_MESA') : '',
  filtroExtra: env('FILTRO_EXTRA', ''),
  // Servidores centrales (venta del mes y mismo día del año anterior)
  colLocal: identificador(env('COL_LOCAL', 'local'), 'COL_LOCAL'),
  tablaCentral: identificador(env('TABLA_CENTRAL', env('TABLA_VENTAS', 'dbo.emitidos')), 'TABLA_CENTRAL'),
  centralTimeoutMs: Number(env('CENTRAL_TIMEOUT_SEGUNDOS', 120)) * 1000,
  // fecha = misma fecha del año pasado; dia_semana = mismo día de la semana (hace 364 días)
  aaModo: env('AA_MODO', 'fecha') === 'dia_semana' ? 'dia_semana' : 'fecha',
};

function cargarTiendas() {
  const archivo = path.join(__dirname, '..', 'config', 'tiendas.json');
  if (!fs.existsSync(archivo)) {
    throw new Error('No existe config/tiendas.json. Copia config/tiendas.example.json y completa las tiendas.');
  }
  const tiendas = JSON.parse(fs.readFileSync(archivo, 'utf8'));
  return tiendas.filter((t) => t.activa !== false);
}

// Servidores centrales: opcional. Si no existe el archivo, no se muestran mes ni año anterior.
function cargarCentrales() {
  const archivo = path.join(__dirname, '..', 'config', 'centrales.json');
  if (!fs.existsSync(archivo)) return [];
  return JSON.parse(fs.readFileSync(archivo, 'utf8')).filter((c) => c.activo !== false && c.host);
}

module.exports = { config, cargarTiendas, cargarCentrales };

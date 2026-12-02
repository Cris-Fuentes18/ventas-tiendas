const { config } = require('./config');

// Canales de venta según el número de mesa. "Caja presencial" es todo lo que no calza en otro rango.
const CANALES = [
  { clave: 'delivery', desde: 700, hasta: 799 },
  { clave: 'kiosko', desde: 500, hasta: 599 },
];
const CANAL_RESTO = 'presencial';

/*
 * Consulta liviana por tienda: venta del día en curso.
 *  1. Toma las ventas de HOY (no anuladas).
 *  2. Por cada PC se queda solo con su Z más reciente (MAX de la columna Z).
 *     Cada PC lleva su propio correlativo de Z, por eso se calcula por PC.
 *  3. Si ese Z ya tenía ventas AYER, todavía es el Z del día anterior
 *     (venta de madrugada antes del cierre) y no se cuenta.
 * Usa rangos de fecha (>= y <) para aprovechar índices y NOLOCK para no bloquear la caja.
 */
function construirConsulta() {
  const { tabla, colFecha, colTotal, colZ, colPc, colHora, filtroExtra } = config;
  const extra = filtroExtra ? `AND (${filtroExtra})` : '';
  const pc = colPc || '0';
  const hora = colHora ? `LTRIM(RTRIM(${colHora}))` : colFecha;
  const { colMesa } = config;
  // Suma y cuenta por canal (solo si está configurada la columna de mesa)
  const porCanal = colMesa ? CANALES.map((c) => `,
         SUM(CASE WHEN d.mesa BETWEEN ${Number(c.desde)} AND ${Number(c.hasta)} THEN 1 ELSE 0 END) AS documentos_${c.clave},
         ISNULL(SUM(CASE WHEN d.mesa BETWEEN ${Number(c.desde)} AND ${Number(c.hasta)} THEN d.total ELSE 0 END), 0) AS total_${c.clave}`).join('') : '';
  const columnasCanal = colMesa ? CANALES.map((c) => `, g.documentos_${c.clave}, g.total_${c.clave}`).join('') : '';
  const mesa = colMesa ? `, ${colMesa} AS mesa` : '';

  return `
SET NOCOUNT ON;
DECLARE @hoy DATETIME = CAST(CAST(GETDATE() AS DATE) AS DATETIME);
DECLARE @manana DATETIME = DATEADD(DAY, 1, @hoy);
DECLARE @ayer DATETIME = DATEADD(DAY, -1, @hoy);

SELECT g.pc, g.z, g.documentos, g.total, g.ultimaVenta${columnasCanal}
FROM (
  SELECT d.pc, d.z, COUNT(*) AS documentos,
         ISNULL(SUM(d.total), 0) AS total, MAX(d.hora) AS ultimaVenta${porCanal}
  FROM (
    SELECT v.*, MAX(v.z) OVER (PARTITION BY v.pc) AS zActual
    FROM (
      SELECT ${pc} AS pc, ${colZ} AS z, ${colTotal} AS total, ${hora} AS hora${mesa}
      FROM ${tabla} WITH (NOLOCK)
      WHERE ${colFecha} >= @hoy AND ${colFecha} < @manana ${extra}
    ) v
  ) d
  WHERE d.z = d.zActual
  GROUP BY d.pc, d.z
) g
WHERE NOT EXISTS (
  SELECT 1 FROM ${tabla} y WITH (NOLOCK)
  WHERE y.${colFecha} >= @ayer AND y.${colFecha} < @hoy
    AND y.${colZ} = g.z AND ${colPc ? `y.${colPc} = g.pc` : '1 = 1'} ${extra}
);

SELECT CONVERT(VARCHAR(10), @hoy, 23) AS fechaTienda;
`;
}

// Convierte las filas de la consulta (una por PC) en el resumen de la tienda
function resumir(filas, info) {
  const r = { fecha: info?.fechaTienda || null, totalDia: 0, documentosDia: 0, ultimaVenta: null };
  const conCanales = !!config.colMesa;
  if (conCanales) {
    r.canales = {};
    for (const c of [...CANALES.map((x) => x.clave), CANAL_RESTO]) r.canales[c] = { total: 0, documentos: 0 };
  }
  for (const f of filas) {
    const total = Number(f.total) || 0;
    const docs = Number(f.documentos) || 0;
    r.totalDia += total;
    r.documentosDia += docs;
    if (conCanales) {
      let totalOtros = 0, docsOtros = 0;
      for (const c of CANALES) {
        const t = Number(f[`total_${c.clave}`]) || 0;
        const n = Number(f[`documentos_${c.clave}`]) || 0;
        r.canales[c.clave].total += t;
        r.canales[c.clave].documentos += n;
        totalOtros += t; docsOtros += n;
      }
      r.canales[CANAL_RESTO].total += total - totalOtros;
      r.canales[CANAL_RESTO].documentos += docs - docsOtros;
    }
    // Hora "HH:MM:SS" (texto) o fecha completa, según la configuración
    const uv = f.ultimaVenta instanceof Date ? f.ultimaVenta.toISOString() : (f.ultimaVenta || null);
    if (uv && (!r.ultimaVenta || uv > r.ultimaVenta)) r.ultimaVenta = uv;
  }
  return r;
}

module.exports = { construirConsulta, resumir, CANALES, CANAL_RESTO };

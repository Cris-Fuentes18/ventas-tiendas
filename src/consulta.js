const { config } = require('./config');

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

  return `
SET NOCOUNT ON;
DECLARE @hoy DATETIME = CAST(CAST(GETDATE() AS DATE) AS DATETIME);
DECLARE @manana DATETIME = DATEADD(DAY, 1, @hoy);
DECLARE @ayer DATETIME = DATEADD(DAY, -1, @hoy);

SELECT g.pc, g.z, g.documentos, g.total, g.ultimaVenta
FROM (
  SELECT d.pc, d.z, COUNT(*) AS documentos,
         ISNULL(SUM(d.total), 0) AS total, MAX(d.hora) AS ultimaVenta
  FROM (
    SELECT v.*, MAX(v.z) OVER (PARTITION BY v.pc) AS zActual
    FROM (
      SELECT ${pc} AS pc, ${colZ} AS z, ${colTotal} AS total, ${hora} AS hora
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
  for (const f of filas) {
    r.totalDia += Number(f.total) || 0;
    r.documentosDia += Number(f.documentos) || 0;
    // Hora "HH:MM:SS" (texto) o fecha completa, según la configuración
    const uv = f.ultimaVenta instanceof Date ? f.ultimaVenta.toISOString() : (f.ultimaVenta || null);
    if (uv && (!r.ultimaVenta || uv > r.ultimaVenta)) r.ultimaVenta = uv;
  }
  return r;
}

module.exports = { construirConsulta, resumir };

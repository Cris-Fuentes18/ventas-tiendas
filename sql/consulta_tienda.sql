-- Misma consulta que ejecuta la herramienta en cada tienda.
-- Sirve para validar en SSMS contra una tienda antes de activar todas.
-- Devuelve una fila por PC con su Z actual; la venta del día es la suma de la columna total.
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
      SELECT [num_pc] AS pc, [caja] AS z, [total] AS total, LTRIM(RTRIM([hora])) AS hora
      FROM [dbo].[emitidos] WITH (NOLOCK)
      WHERE [fecha] >= @hoy AND [fecha] < @manana AND (anulado = 0)
    ) v
  ) d
  WHERE d.z = d.zActual
  GROUP BY d.pc, d.z
) g
WHERE NOT EXISTS (
  SELECT 1 FROM [dbo].[emitidos] y WITH (NOLOCK)
  WHERE y.[fecha] >= @ayer AND y.[fecha] < @hoy
    AND y.[caja] = g.z AND y.[num_pc] = g.pc AND (anulado = 0)
);

SELECT CONVERT(VARCHAR(10), @hoy, 23) AS fechaTienda;

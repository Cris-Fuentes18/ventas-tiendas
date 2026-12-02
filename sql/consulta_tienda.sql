-- Misma consulta que ejecuta la herramienta en cada tienda.
-- Sirve para validar en SSMS contra una tienda antes de activar todas.
-- Devuelve una fila por PC con su Z actual; la venta del día es la suma de la columna total.
-- Canales por mesa: 700-799 Delivery, 500-599 Kiosko, el resto Caja presencial (total - delivery - kiosko).
SET NOCOUNT ON;
DECLARE @hoy DATETIME = CAST(CAST(GETDATE() AS DATE) AS DATETIME);
DECLARE @manana DATETIME = DATEADD(DAY, 1, @hoy);
DECLARE @ayer DATETIME = DATEADD(DAY, -1, @hoy);

SELECT g.pc, g.z, g.documentos, g.total, g.ultimaVenta, g.documentos_delivery, g.total_delivery, g.documentos_kiosko, g.total_kiosko
FROM (
  SELECT d.pc, d.z, COUNT(*) AS documentos,
         ISNULL(SUM(d.total), 0) AS total, MAX(d.hora) AS ultimaVenta,
         SUM(CASE WHEN d.mesa BETWEEN 700 AND 799 THEN 1 ELSE 0 END) AS documentos_delivery,
         ISNULL(SUM(CASE WHEN d.mesa BETWEEN 700 AND 799 THEN d.total ELSE 0 END), 0) AS total_delivery,
         SUM(CASE WHEN d.mesa BETWEEN 500 AND 599 THEN 1 ELSE 0 END) AS documentos_kiosko,
         ISNULL(SUM(CASE WHEN d.mesa BETWEEN 500 AND 599 THEN d.total ELSE 0 END), 0) AS total_kiosko
  FROM (
    SELECT v.*, MAX(v.z) OVER (PARTITION BY v.pc) AS zActual
    FROM (
      SELECT [num_pc] AS pc, [caja] AS z, [total] AS total, LTRIM(RTRIM([hora])) AS hora, [mesa] AS mesa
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

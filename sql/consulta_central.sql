-- Misma consulta que ejecuta la herramienta en cada servidor central.
-- Ejecutar en SSMS para validar. Cambiar las fechas (formato AAAAMMDD):
--   @pHoy = hoy, @pInicioMes = día 1 del mes, @pAA = mismo día del año anterior.
DECLARE @pHoy VARCHAR(8) = '20261202';
DECLARE @pInicioMes VARCHAR(8) = '20261201';
DECLARE @pAA VARCHAR(8) = '20251202';
SET NOCOUNT ON;
DECLARE @hoy DATETIME = CAST(@pHoy AS DATETIME);
DECLARE @inicioMes DATETIME = CAST(@pInicioMes AS DATETIME);
DECLARE @aa DATETIME = CAST(@pAA AS DATETIME);
DECLARE @aaSig DATETIME = DATEADD(DAY, 1, @aa);

SELECT CAST([local] AS VARCHAR(20)) AS local, 'mes' AS tipo, ISNULL(SUM([total]), 0) AS total
FROM [dbo].[emitidos] WITH (NOLOCK)
WHERE [fecha] >= @inicioMes AND [fecha] < @hoy AND (anulado = 0)
GROUP BY [local]
UNION ALL
SELECT CAST([local] AS VARCHAR(20)), 'aa', ISNULL(SUM([total]), 0)
FROM [dbo].[emitidos] WITH (NOLOCK)
WHERE [fecha] >= @aa AND [fecha] < @aaSig AND (anulado = 0)
GROUP BY [local];

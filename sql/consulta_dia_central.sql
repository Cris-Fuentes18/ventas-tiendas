-- Consulta de un día anterior en un servidor central (la misma que usa el calendario).
-- Cambiar las fechas (formato AAAAMMDD): @pDia = día elegido, @pInicioMes = día 1 de ese mes,
-- @pAA = mismo día del año anterior.
DECLARE @pDia VARCHAR(8) = '20261201';
DECLARE @pInicioMes VARCHAR(8) = '20261201';
DECLARE @pAA VARCHAR(8) = '20251201';
SET NOCOUNT ON;
DECLARE @dia DATETIME = CAST(@pDia AS DATETIME);
DECLARE @diaSig DATETIME = DATEADD(DAY, 1, @dia);
DECLARE @inicioMes DATETIME = CAST(@pInicioMes AS DATETIME);
DECLARE @aa DATETIME = CAST(@pAA AS DATETIME);
DECLARE @aaSig DATETIME = DATEADD(DAY, 1, @aa);

-- 1) Día elegido, por local y canal
SELECT CAST([local] AS VARCHAR(20)) AS local, COUNT(*) AS documentos,
  ISNULL(SUM([total]), 0) AS total, MAX(LTRIM(RTRIM([hora]))) AS ultimaVenta,
  SUM(CASE WHEN [mesa] BETWEEN 700 AND 799 THEN 1 ELSE 0 END) AS documentos_delivery,
  ISNULL(SUM(CASE WHEN [mesa] BETWEEN 700 AND 799 THEN [total] ELSE 0 END), 0) AS total_delivery,
  SUM(CASE WHEN [mesa] BETWEEN 500 AND 599 THEN 1 ELSE 0 END) AS documentos_kiosko,
  ISNULL(SUM(CASE WHEN [mesa] BETWEEN 500 AND 599 THEN [total] ELSE 0 END), 0) AS total_kiosko
FROM [dbo].[emitidos] WITH (NOLOCK)
WHERE [fecha] >= @dia AND [fecha] < @diaSig AND (anulado = 0)
GROUP BY [local];

-- 2) Mes antes del día elegido y mismo día del año anterior, por local
SELECT CAST([local] AS VARCHAR(20)) AS local, 'mes' AS tipo, ISNULL(SUM([total]), 0) AS total
FROM [dbo].[emitidos] WITH (NOLOCK)
WHERE [fecha] >= @inicioMes AND [fecha] < @dia AND (anulado = 0)
GROUP BY [local]
UNION ALL
SELECT CAST([local] AS VARCHAR(20)), 'aa', ISNULL(SUM([total]), 0)
FROM [dbo].[emitidos] WITH (NOLOCK)
WHERE [fecha] >= @aa AND [fecha] < @aaSig AND (anulado = 0)
GROUP BY [local];

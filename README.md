# Ventas tiendas

Interfaz web para que Operaciones revise la venta del día de cada tienda en cualquier momento.

## Cómo funciona

```
 [Tiendas: SQL Server]  <-- consulta liviana cada N min --  [Recolector + web (este proyecto)]  <-- navegador --  Operaciones
```

- Un **recolector** se conecta a cada tienda cada `INTERVALO_MINUTOS` (5 por defecto) y ejecuta una consulta corta sobre `dbo.emitidos` (con `NOLOCK` y filtro por rango de fecha, para usar índices y no bloquear la caja).
- El resultado se guarda en `data/ultimo.json`. La **página web solo lee ese resultado**: da igual cuántas personas la abran, las tiendas reciben una sola consulta por ciclo.
- Si una tienda no responde, se muestra su último dato bueno del día marcado como "Sin conexión".

### Lógica de la venta del día

Por cada tienda se suman las ventas de **hoy** (sin anulados), considerando por cada PC (`num_pc`) solo su **Z más reciente**. Si ese Z ya tenía ventas ayer, todavía corresponde al cierre del día anterior (venta de madrugada) y no se cuenta. El Z no se muestra en la pantalla; solo se usa para el cálculo.

### Canales de venta

Se calculan según la columna `mesa` (`COL_MESA` en `.env`):

| Canal | Mesas |
|---|---|
| Delivery | 700 a 799 |
| Kiosko | 500 a 599 |
| Caja presencial | todas las demás |

Los rangos están en la lista `CANALES` al inicio de `src/consulta.js`. En la página, el filtro "Canales" es un desplegable estilo Excel: se marcan uno o más canales (ej: Caja presencial + Delivery) y los totales suman solo los marcados.

### Venta del mes y mismo día del año anterior

Se obtienen de los **servidores centrales** (`dbo.emitidos` consolidado), uno para Tarragona y otro para Elemental / Pollo Stop / BiMarca:

- Se consultan **una vez al día** (al iniciar y luego cada 30 min se revisa si cambió el día o hubo error), porque el central es lento. El resultado se guarda en `data/central.json`.
- **Venta del mes** = venta desde el día 1 hasta ayer (central) + venta de hoy (tiendas).
- **Mismo día año anterior** = venta del día completo. Con `AA_MODO=fecha` es la misma fecha; con `AA_MODO=dia_semana` es el mismo día de la semana (hace 364 días).
- Estas dos cifras son siempre con **todos los canales** (el filtro de canal no las afecta); el filtro de marca sí.
- Cada tienda indica su servidor central con el campo `"central"` en `config/tiendas.json`, y se cruza por el código de local (`COL_LOCAL`). Las IPs y credenciales de los centrales van en `config/centrales.json` (copiar desde `config/centrales.example.json`).

### Días anteriores (calendario)

Junto a los filtros hay un selector de fecha. **Hoy** muestra la venta en vivo de las tiendas; al elegir un **día anterior** se consulta ese día en los servidores centrales:

- Una consulta por servidor central con: venta del día elegido por local y canal, venta del mes hasta ese día y venta del mismo día del año anterior.
- Para días anteriores se usa la **fecha calendario** (como el mes y el año anterior); la lógica de "Z actual por PC" aplica solo a la venta en vivo de hoy.
- El resultado se guarda en memoria por 1 hora: si otra persona pide el mismo día, no se vuelve a consultar.
- La vista de un día anterior no se refresca sola. El botón **Hoy** vuelve a la venta en vivo.
- Para probar la consulta en SSMS: `sql/consulta_dia_central.sql`.

## Requisitos

- Node.js 18 o superior.
- Un equipo (PC o servidor) **con acceso por red/VPN a todas las tiendas** por el puerto de SQL Server (1433 o el que uses).
- Un usuario SQL de **solo lectura** sobre la tabla de ventas en cada tienda.

## Instalación

```bash
git clone https://github.com/<organizacion>/ventas-tiendas.git
cd ventas-tiendas
npm install
cp .env.example .env                              # en Windows: copy .env.example .env
cp config/tiendas.example.json config/tiendas.json
```

1. Edita `.env`: credenciales SQL, nombres reales de columnas (`COL_FECHA`, `COL_TOTAL`, `COL_Z`) y, si corresponde, `FILTRO_EXTRA` para excluir anulados o notas de crédito.
2. Edita `config/tiendas.json` con todas las tiendas. Campos por tienda:

| Campo | Obligatorio | Descripción |
|---|---|---|
| `id` | sí | Código de la tienda |
| `nombre` | sí | Nombre que se muestra |
| `host` | sí | IP o nombre del servidor SQL de la tienda |
| `puerto` | no | Si es distinto de `SQL_PUERTO` |
| `instancia` | no | Instancia con nombre (ej: `SQLEXPRESS`) |
| `base`, `usuario`, `clave` | no | Si son distintos de los de `.env` |
| `central` | no | `tarragona` o `juan-batlle`: servidor central para mes y año anterior |
| `activa` | no | `false` para no consultarla |

> `.env` y `config/tiendas.json` están en `.gitignore`: **las claves e IPs no se suben a GitHub**.

## Ejecutar

```bash
npm start        # modo real
npm run demo     # datos simulados, para probar la pantalla sin conectarse a tiendas
```

Abrir `http://localhost:3000`. Si definiste `APP_USUARIO` y `APP_CLAVE`, el navegador pedirá usuario y clave.

### Dejarlo corriendo siempre (Windows)

Con [PM2](https://pm2.keymetrics.io/):

```bash
npm install -g pm2 pm2-windows-startup
pm2 start src/server.js --name ventas-tiendas
pm2 save
pm2-startup install
```

Logs: `pm2 logs ventas-tiendas`.

## Publicarlo para Operaciones

El equipo donde corre debe tener la VPN a las tiendas. Para dar una URL pública sin abrir puertos del firewall, una opción es **Cloudflare Tunnel** (`cloudflared`) apuntando a `http://localhost:3000`. En ese caso deja siempre activo el login (`APP_USUARIO` / `APP_CLAVE`).

## Estructura

```
src/config.js       Lee .env y config/tiendas.json
src/consulta.js     SQL por tienda y cálculo Z del día / madrugada
src/recolector.js   Consulta las tiendas en paralelo y guarda el resultado
src/central.js      Consulta los servidores centrales (mes y año anterior) una vez al día
src/historico.js    Ventas de un día anterior desde los servidores centrales (calendario)
src/server.js       Servidor web + API /api/ventas
src/demo.js         Datos simulados para npm run demo
public/index.html   Pantalla de Operaciones
public/estadisticas.html  Gráficos (ranking, año anterior, canales y marcas); se abre desde "Ver estadísticas"
public/comun.css    Estilos compartidos por ambas páginas
public/comun.js     Lista de marcas, formatos y filtro de canales compartidos por ambas páginas
public/img/logos/   Logos de las marcas con fondo transparente (versión normal y "-oscuro" para fondo negro)
public/fonts/       Tipografía Barlow (OFL); aquí se agregan los archivos de Grota Sans si se tiene la licencia
```

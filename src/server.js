const path = require('path');
const express = require('express');
const { config } = require('./config');
const { recolectar, obtenerEstado } = require('./recolector');
const { programarCentral, centralDeTienda, resumenCentral } = require('./central');
const { ventasDeDia } = require('./historico');

const modoDemo = process.argv.includes('--demo');
const app = express();

// Login básico opcional (APP_USUARIO / APP_CLAVE en .env)
if (config.usuarioApp && config.claveApp) {
  app.use((req, res, next) => {
    const [tipo, valor] = (req.headers.authorization || '').split(' ');
    if (tipo === 'Basic' && valor) {
      const [u, ...resto] = Buffer.from(valor, 'base64').toString().split(':');
      if (u === config.usuarioApp && resto.join(':') === config.claveApp) return next();
    }
    res.set('WWW-Authenticate', 'Basic realm="Ventas tiendas", charset="UTF-8"');
    res.status(401).send('Acceso restringido');
  });
}

app.use(express.static(path.join(__dirname, '..', 'public')));

// La página solo lee el último resultado guardado: no genera consultas a las tiendas.
// Con ?fecha=AAAA-MM-DD (día anterior) se consulta ese día en los servidores centrales.
app.get('/api/ventas', async (req, res) => {
  const hoy = new Date().toLocaleDateString('sv-SE');
  if (req.query.fecha && req.query.fecha !== hoy) {
    try {
      const dia = await ventasDeDia(String(req.query.fecha), opcionesHistorico);
      return res.json({ ...dia, intervaloMinutos: config.intervaloMs / 60000, demo: modoDemo });
    } catch (err) {
      return res.status(err.status || 502).json({ error: err.message });
    }
  }
  const e = obtenerEstado();
  // Se agrega a cada tienda el dato del servidor central (mes hasta ayer y mismo día del año anterior)
  const tiendas = e.tiendas.map((t) => {
    const c = centralDeTienda(t);
    return c ? { ...t, mesHastaAyer: c.mesHastaAyer, diaAA: c.diaAA } : t;
  });
  res.json({ ...e, tiendas, central: resumenCentral(), intervaloMinutos: config.intervaloMs / 60000, demo: modoDemo });
});

const { opciones, opcionesCentral, opcionesHistorico } = modoDemo ? (() => {
  const { tiendasDemo, consultarDemo, centralesDemo, consultarCentralDemo, consultarCentralDiaDemo } = require('./demo');
  return {
    opciones: { tiendas: tiendasDemo, consultar: consultarDemo },
    opcionesCentral: { centrales: centralesDemo, consultar: consultarCentralDemo },
    opcionesHistorico: { tiendas: tiendasDemo, centrales: centralesDemo, consultar: consultarCentralDiaDemo },
  };
})() : { opciones: {}, opcionesCentral: {}, opcionesHistorico: {} };

app.listen(config.puerto, () => {
  console.log(`Ventas tiendas escuchando en http://localhost:${config.puerto}${modoDemo ? ' (MODO DEMO)' : ''}`);
  recolectar(opciones);
  setInterval(() => recolectar(opciones), config.intervaloMs);
  programarCentral(opcionesCentral);
});

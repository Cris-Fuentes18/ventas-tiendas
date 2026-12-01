const path = require('path');
const express = require('express');
const { config } = require('./config');
const { recolectar, obtenerEstado } = require('./recolector');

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

// La página solo lee el último resultado guardado: no genera consultas a las tiendas
app.get('/api/ventas', (req, res) => {
  const e = obtenerEstado();
  res.json({ ...e, intervaloMinutos: config.intervaloMs / 60000, demo: modoDemo });
});

const opciones = modoDemo ? (() => {
  const { tiendasDemo, consultarDemo } = require('./demo');
  return { tiendas: tiendasDemo, consultar: consultarDemo };
})() : {};

app.listen(config.puerto, () => {
  console.log(`Ventas tiendas escuchando en http://localhost:${config.puerto}${modoDemo ? ' (MODO DEMO)' : ''}`);
  recolectar(opciones);
  setInterval(() => recolectar(opciones), config.intervaloMs);
});

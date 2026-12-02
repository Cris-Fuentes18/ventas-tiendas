// Datos simulados para probar la interfaz sin conectarse a las tiendas (npm run demo)
const NOMBRES = ['PASEO PROVIDENCIA', 'ARAUCO MAIPU', 'PORTAL ÑUÑOA', 'ELE MALL CURICO', 'ELE PASEO CHILOE',
  'PS CURICO', 'PS PORTAL TEMUCO', 'BI LA PINTANA', 'TERMINAL TEMUCO', 'LIDER LA SERENA', 'EL LLANO', 'PASEO RANCAGUA'];

const centralDe = (n) => (/^(ELE|PS|BI) /.test(n) ? 'juan-batlle' : 'tarragona');
const tiendasDemo = NOMBRES.map((n, i) => ({ id: `T${String(i + 1).padStart(3, '0')}`, nombre: n, central: centralDe(n) }));

async function consultarDemo(tienda) {
  await new Promise((r) => setTimeout(r, 50 + Math.random() * 200));
  const idx = Number(tienda.id.slice(1));
  if (idx === 9) {
    return { id: tienda.id, nombre: tienda.nombre, central: tienda.central, host: `10.10.${idx}.10`, ok: false, error: 'Failed to connect to 10.10.9.10:1433 in 15000ms', consultado: new Date().toISOString(), ms: 15000 };
  }
  const dia = Math.round(300000 + Math.random() * 1500000);
  const delivery = Math.round(dia * (0.1 + Math.random() * 0.2));
  const kiosko = idx % 4 === 0 ? 0 : Math.round(dia * (0.1 + Math.random() * 0.25));
  const presencial = dia - delivery - kiosko;
  const docs = (m) => Math.round(m / 9000);
  return {
    id: tienda.id, nombre: tienda.nombre, central: tienda.central, host: `10.10.${idx}.10`, ok: true,
    fecha: new Date().toLocaleDateString('sv-SE'),
    totalDia: dia, documentosDia: docs(delivery) + docs(kiosko) + docs(presencial),
    canales: {
      delivery: { total: delivery, documentos: docs(delivery) },
      kiosko: { total: kiosko, documentos: docs(kiosko) },
      presencial: { total: presencial, documentos: docs(presencial) },
    },
    ultimaVenta: new Date(Date.now() - Math.random() * 40 * 60000).toISOString(),
    consultado: new Date().toISOString(), ms: Math.round(100 + Math.random() * 400),
  };
}

// Servidores centrales simulados: mes hasta ayer y mismo día del año anterior por local
const centralesDemo = [{ id: 'tarragona' }, { id: 'juan-batlle' }];
async function consultarCentralDemo(central, f) {
  await new Promise((r) => setTimeout(r, 300));
  const diasMes = Number(f.hoy.slice(8, 10)) - 1;
  return tiendasDemo.filter((t) => t.central === central.id).flatMap((t) => [
    { local: t.id, tipo: 'mes', total: Math.round(diasMes * (700000 + Math.random() * 900000)) },
    { local: t.id, tipo: 'aa', total: Math.round(600000 + Math.random() * 1400000) },
  ]);
}

// Día anterior simulado (lo que devolvería el servidor central para esa fecha)
async function consultarCentralDiaDemo(central, f) {
  await new Promise((r) => setTimeout(r, 1200)); // simula una consulta lenta
  const diasAntes = Number(f.hoy.slice(8, 10)) - 1;
  const ts = tiendasDemo.filter((t) => t.central === central.id);
  const dia = ts.map((t) => {
    const total = Math.round(500000 + Math.random() * 1600000);
    const delivery = Math.round(total * (0.1 + Math.random() * 0.2));
    const kiosko = Math.round(total * (0.1 + Math.random() * 0.2));
    return { local: t.id, documentos: Math.round(total / 9000), total, ultimaVenta: '23:4' + Math.floor(Math.random() * 10) + ':00',
      documentos_delivery: Math.round(delivery / 9000), total_delivery: delivery, documentos_kiosko: Math.round(kiosko / 9000), total_kiosko: kiosko };
  });
  const otros = ts.flatMap((t) => [
    { local: t.id, tipo: 'mes', total: Math.round(diasAntes * (700000 + Math.random() * 900000)) },
    { local: t.id, tipo: 'aa', total: Math.round(600000 + Math.random() * 1400000) },
  ]);
  return { dia, otros };
}

module.exports = { tiendasDemo, consultarDemo, centralesDemo, consultarCentralDemo, consultarCentralDiaDemo };

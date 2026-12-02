// Datos simulados para probar la interfaz sin conectarse a las tiendas (npm run demo)
const NOMBRES = ['PASEO PROVIDENCIA', 'ARAUCO MAIPU', 'PORTAL ÑUÑOA', 'ELE MALL CURICO', 'ELE PASEO CHILOE',
  'PS CURICO', 'PS PORTAL TEMUCO', 'BI LA PINTANA', 'TERMINAL TEMUCO', 'LIDER LA SERENA', 'EL LLANO', 'PASEO RANCAGUA'];

const tiendasDemo = NOMBRES.map((n, i) => ({ id: `T${String(i + 1).padStart(3, '0')}`, nombre: n }));

async function consultarDemo(tienda) {
  await new Promise((r) => setTimeout(r, 50 + Math.random() * 200));
  const idx = Number(tienda.id.slice(1));
  if (idx === 9) {
    return { id: tienda.id, nombre: tienda.nombre, host: `10.10.${idx}.10`, ok: false, error: 'Failed to connect to 10.10.9.10:1433 in 15000ms', consultado: new Date().toISOString(), ms: 15000 };
  }
  const dia = Math.round(300000 + Math.random() * 1500000);
  const delivery = Math.round(dia * (0.1 + Math.random() * 0.2));
  const kiosko = idx % 4 === 0 ? 0 : Math.round(dia * (0.1 + Math.random() * 0.25));
  const presencial = dia - delivery - kiosko;
  const docs = (m) => Math.round(m / 9000);
  return {
    id: tienda.id, nombre: tienda.nombre, host: `10.10.${idx}.10`, ok: true,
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

module.exports = { tiendasDemo, consultarDemo };

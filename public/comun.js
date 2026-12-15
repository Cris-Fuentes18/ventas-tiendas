// Código compartido por index.html y estadisticas.html (marcas, formatos y filtro de canales)
const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
const num = new Intl.NumberFormat('es-CL');
const pct = new Intl.NumberFormat('es-CL', { style: 'percent', maximumFractionDigits: 1 });
// Acepta "HH:MM:SS" (columna hora de la tienda) o una fecha ISO
const hora = (v) => !v ? '–' : /^\d{1,2}:\d{2}/.test(v) ? v.slice(0, 5)
  : new Date(v).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoyIso = () => new Date().toLocaleDateString('sv-SE');
const fechaLarga = (iso) => new Date(iso + 'T12:00').toLocaleDateString('es-CL', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });

// Marcas según cómo empieza el nombre de la tienda (prefijo + espacio).
// Para agregar o renombrar una marca, editar solo esta lista.
const MARCAS = [
  { prefijo: 'ELE ', nombre: 'Elemental', color: 'var(--elemental)', logo: 'img/logos/elemental-oscuro.png' },
  { prefijo: 'PS ', nombre: 'Pollo Stop', color: 'var(--pollostop)', logo: 'img/logos/pollo-stop-oscuro.png' },
  { prefijo: 'BI ', nombre: 'BiMarca', color: 'var(--bimarca)', logo: null },
];
const MARCA_RESTO = { nombre: 'Tarragona', color: 'var(--tarragona)', logo: 'img/logos/tarragona-oscuro.png' }; // tiendas sin prefijo
const TODAS_MARCAS = [MARCA_RESTO, ...MARCAS];
const marcaObj = (nombre) => MARCAS.find((m) => String(nombre).toUpperCase().startsWith(m.prefijo)) || MARCA_RESTO;
const marcaDe = (nombre) => marcaObj(nombre).nombre;

document.getElementById('marca').innerHTML = ['<option value="">Todas las marcas</option>']
  .concat(TODAS_MARCAS.map((m) => `<option value="${esc(m.nombre)}">${esc(m.nombre)}</option>`))
  .join('');

const casillasCanal = [...document.querySelectorAll('#canal input.op')];

// Canales marcados; null = todos (no hace falta sumar por canal)
function canalesElegidos() {
  const marcados = casillasCanal.filter((c) => c.checked).map((c) => c.value);
  return marcados.length === casillasCanal.length ? null : marcados;
}

// Venta y documentos de una tienda sumando los canales elegidos
function ventaDe(t, canales) {
  if (t.totalDia === undefined) return null;
  if (!canales) return { total: t.totalDia, documentos: t.documentosDia };
  if (!t.canales) return null; // la tienda no trae detalle por canal
  return canales.reduce((a, c) => ({
    total: a.total + (t.canales[c]?.total || 0),
    documentos: a.documentos + (t.canales[c]?.documentos || 0),
  }), { total: 0, documentos: 0 });
}

// Filtro de canales desplegable, como el de Excel
// Cada página define qué hacer cuando cambia el filtro
let alCambiarCanal = () => {};
const multi = document.getElementById('canal');
const btnCanal = multi.querySelector('.multi-btn');
const panelCanal = multi.querySelector('.multi-panel');
const selTodo = multi.querySelector('.sel-todo');

function actualizarFiltroCanal() {
  const marcados = casillasCanal.filter((c) => c.checked);
  selTodo.checked = marcados.length === casillasCanal.length;
  selTodo.indeterminate = marcados.length > 0 && !selTodo.checked;
  multi.querySelector('.texto').textContent = selTodo.checked ? 'Canales: Todos'
    : marcados.length ? 'Canales: ' + marcados.map((c) => c.parentElement.textContent.trim()).join(' + ')
    : 'Canales: Ninguno';
  alCambiarCanal();
}
const abrirPanel = (abrir) => { panelCanal.hidden = !abrir; btnCanal.setAttribute('aria-expanded', abrir); };
btnCanal.addEventListener('click', () => abrirPanel(panelCanal.hidden));
document.addEventListener('click', (e) => { if (!multi.contains(e.target)) abrirPanel(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') abrirPanel(false); });
selTodo.addEventListener('change', () => { casillasCanal.forEach((c) => (c.checked = selTodo.checked)); actualizarFiltroCanal(); });
casillasCanal.forEach((c) => c.addEventListener('change', actualizarFiltroCanal));

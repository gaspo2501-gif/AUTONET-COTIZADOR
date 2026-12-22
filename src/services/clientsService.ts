import { CommercialBudget } from './quoteService';
import { BoletoRecord } from './boletoHistoryService';
import { WaitingSearch } from './waitingService';
import { Vehicle } from '../types/stock';
import { normalizePatent } from '../utils/vehicleIdentity';

/**
 * MÓDULO CLIENTES
 * No guarda nada nuevo: junta en una ficha por persona lo que ya está en la app
 * (cotizaciones, boletos, ventas y clientes en espera), reconociendo a la misma persona
 * por teléfono, DNI o nombre completo.
 */
export type ClientEventKind = 'cotizacion' | 'boleto' | 'venta' | 'espera';

export interface ClientEvent {
  kind: ClientEventKind;
  fecha: string;
  titulo: string;
  detalle?: string;
  patente?: string;
  budget?: CommercialBudget;
  boleto?: BoletoRecord;
  search?: WaitingSearch;
  vehicle?: Vehicle;
}

export interface Client {
  key: string;
  nombre: string;
  telefono?: string;
  dni?: string;
  domicilio?: string;
  localidad?: string;
  email?: string;
  eventos: ClientEvent[];
  cotizaciones: number;
  compras: number;
  enEspera: number;
  ultimaActividad: string;
}

const digits = (s?: string) => String(s || '').replace(/\D/g, '');
/** Últimos 10 dígitos: 299 4290620, 0299-15-4290620 y +54 9 299 4290620 quedan iguales */
const phoneKey = (s?: string) => {
  let d = digits(s).replace(/^54/, '').replace(/^9/, '').replace(/^0/, '');
  d = d.replace(/^(\d{2,4})15/, '$1');
  return d.length >= 8 ? d.slice(-10) : '';
};
const nameKey = (s?: string) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
const titleCase = (s: string) => s.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

export function buildClients(budgets: CommercialBudget[], boletos: BoletoRecord[], vehicles: Vehicle[], searches: WaitingSearch[]): Client[] {
  const clients: Client[] = [];
  const byPhone = new Map<string, Client>();
  const byDni = new Map<string, Client>();
  const byName = new Map<string, Client>();

  const find = (nombre?: string, telefono?: string, dni?: string) => {
    const p = phoneKey(telefono);
    const d = digits(dni);
    const n = nameKey(nombre);
    return (p && byPhone.get(p)) || (d.length >= 7 && byDni.get(d)) || (n.includes(' ') && byName.get(n)) || undefined;
  };
  const upsert = (info: { nombre?: string; telefono?: string; dni?: string; domicilio?: string; localidad?: string; email?: string }, ev: ClientEvent) => {
    const nombre = (info.nombre || '').trim();
    if (!nombre && !phoneKey(info.telefono)) return;
    let c = find(nombre, info.telefono, info.dni);
    if (!c) {
      c = { key: '', nombre: nombre ? titleCase(nombre) : 'Sin nombre', eventos: [], cotizaciones: 0, compras: 0, enEspera: 0, ultimaActividad: ev.fecha };
      clients.push(c);
    }
    if (nombre && (c.nombre === 'Sin nombre' || nombre.length > c.nombre.length)) c.nombre = titleCase(nombre);
    c.telefono = c.telefono || info.telefono || undefined;
    c.dni = c.dni || info.dni || undefined;
    c.domicilio = c.domicilio || info.domicilio || undefined;
    c.localidad = c.localidad || info.localidad || undefined;
    c.email = c.email || info.email || undefined;
    c.eventos.push(ev);
    if (ev.fecha > c.ultimaActividad) c.ultimaActividad = ev.fecha;
    const p = phoneKey(c.telefono);
    const d = digits(c.dni);
    const n = nameKey(c.nombre);
    if (p) byPhone.set(p, c);
    if (d.length >= 7) byDni.set(d, c);
    if (n.includes(' ')) byName.set(n, c);
    c.key = p || (d.length >= 7 ? `dni-${d}` : `n-${n}`);
  };

  // Boletos primero: traen el dato más completo (DNI, domicilio)
  for (const b of boletos) {
    const cl = b.data?.cliente;
    upsert(
      { nombre: cl?.nombreCompleto || b.clienteNombre, telefono: cl?.telefono, dni: cl?.dni || b.clienteDni, domicilio: cl?.direccion, localidad: cl?.localidad, email: cl?.email },
      {
        kind: 'boleto',
        fecha: b.createdAt,
        titulo: `Boleto · ${b.vehiculo.marca} ${b.vehiculo.modelo} ${b.vehiculo.anio}`,
        detalle: b.total ? `Total ${new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(b.total)}` : undefined,
        patente: b.vehiculo.patente,
        boleto: b,
      }
    );
    // Crédito a nombre de otra persona: el solicitante también tiene su ficha
    const sol = b.data?.titularDistinto?.activo ? b.data.titularDistinto.solicitante : undefined;
    if (sol?.nombreCompleto) {
      upsert(
        { nombre: sol.nombreCompleto, telefono: sol.telefono, dni: sol.dni, domicilio: sol.direccion, localidad: sol.localidad, email: sol.email },
        {
          kind: 'boleto',
          fecha: b.createdAt,
          titulo: `Boleto (crédito a su nombre) · ${b.vehiculo.marca} ${b.vehiculo.modelo} ${b.vehiculo.anio}`,
          detalle: `La unidad va a nombre de ${cl?.nombreCompleto || b.clienteNombre}`,
          patente: b.vehiculo.patente,
          boleto: b,
        }
      );
    }
  }
  // Ventas propias registradas en la unidad
  for (const v of vehicles) {
    if (v.estado !== 'Vendido' || v.saleOwner !== 'self' || !(v.clienteNombre || v.clienteTelefono)) continue;
    upsert(
      { nombre: v.clienteNombre, telefono: v.clienteTelefono, dni: v.clienteDni },
      {
        kind: 'venta',
        fecha: v.soldAt || v.fechaActualizacion,
        titulo: `Compró ${v.marca} ${v.modelo} ${v.anio}`,
        patente: v.patente,
        vehicle: v,
      }
    );
  }
  for (const b of budgets) {
    if (!b.datosCliente?.nombre && !b.datosCliente?.telefono) continue;
    upsert(
      { nombre: b.datosCliente.nombre, telefono: b.datosCliente.telefono },
      {
        kind: 'cotizacion',
        fecha: b.fechaEmision,
        titulo: `Cotización · ${b.vehiculo.marca} ${b.vehiculo.modelo} ${b.vehiculo.anio}`,
        detalle: b.seguimiento?.nota,
        patente: b.vehiculo.patente,
        budget: b,
      }
    );
  }
  for (const s of searches) {
    upsert(
      { nombre: s.nombre, telefono: s.telefono },
      { kind: 'espera', fecha: s.createdAt, titulo: `Busca ${s.busca}`, detalle: s.estado === 'cerrada' ? 'Búsqueda cerrada' : s.notas, search: s }
    );
  }

  for (const c of clients) {
    c.eventos.sort((a, b) => (a.fecha < b.fecha ? 1 : -1));
    c.cotizaciones = c.eventos.filter((e) => e.kind === 'cotizacion').length;
    // Una compra por unidad (boleto y venta de la misma patente cuentan una vez)
    c.compras = new Set(c.eventos.filter((e) => e.kind === 'boleto' || e.kind === 'venta').map((e) => normalizePatent(e.patente || ''))).size;
    c.enEspera = c.eventos.filter((e) => e.kind === 'espera' && e.search?.estado === 'activa').length;
  }
  return clients.sort((a, b) => (a.ultimaActividad < b.ultimaActividad ? 1 : -1));
}

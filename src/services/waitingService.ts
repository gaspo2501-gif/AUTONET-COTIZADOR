import { SyncedCollection } from './syncedCollection';
import { Vehicle } from '../types/stock';
import { normalizePatent } from '../utils/vehicleIdentity';
import { formatCurrency, formatKm } from '../utils/formatters';
import { ADVISOR_INFO } from '../constants/advisor';
import { quoteService } from './quoteService';

/**
 * CLIENTES EN ESPERA
 * "Juan busca Hilux 2019 en adelante, hasta $35 M". Cuando entra al stock (PDF o web) una unidad
 * que coincide, aparece en Inicio con el WhatsApp listo para mandar.
 */
export interface WaitingSearch {
  id: string;
  nombre: string;
  telefono?: string;
  /** Lo que busca, en texto libre: "Hilux", "Toyota Hilux SRX", "Amarok V6", "Cronos" */
  busca: string;
  anioDesde?: number | null;
  precioHasta?: number | null;
  kmHasta?: number | null;
  caja?: 'Manual' | 'Automática' | '';
  notas?: string;
  createdAt: string;
  /** Activa = se sigue buscando. Cerrada = ya compró o no le interesa más. */
  estado: 'activa' | 'cerrada';
  /** Unidades ya avisadas o descartadas para este cliente (patentes normalizadas) */
  vistas?: string[];
  updatedAt?: string;
  deleted?: boolean;
}

export interface WaitingMatch {
  search: WaitingSearch;
  vehicle: Vehicle;
  /** Entró después de anotar al cliente (lo que se avisa en Inicio) */
  nueva: boolean;
}

const store = new SyncedCollection<WaitingSearch>('clientesEspera', 'autonet_clientes_espera_v1', {
  sort: (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
});

export const waitingService = {
  getAll: () => store.getAll(),
  subscribe: (fn: (items: WaitingSearch[]) => void) => store.subscribe(fn),
  save(s: Omit<WaitingSearch, 'id' | 'createdAt' | 'estado'> & Partial<Pick<WaitingSearch, 'id' | 'createdAt' | 'estado'>>): WaitingSearch {
    return store.upsert({
      ...s,
      id: s.id || `ESP-${Date.now().toString(36).toUpperCase()}`,
      createdAt: s.createdAt || new Date().toISOString(),
      estado: s.estado || 'activa',
    } as WaitingSearch);
  },
  /** Marca una unidad como avisada / descartada para ese cliente (deja de aparecer en Inicio). */
  markSeen(searchId: string, patente: string) {
    const s = store.getAll().find((x) => x.id === searchId);
    if (!s) return;
    const p = normalizePatent(patente);
    if ((s.vistas || []).includes(p)) return;
    store.update(searchId, { vistas: [...(s.vistas || []), p] });
  },
  setEstado(searchId: string, estado: WaitingSearch['estado']) {
    store.update(searchId, { estado });
  },
  remove: (id: string) => store.remove(id),
};

const norm = (s: string) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Alias comunes que se escriben distinto en la lista y en la cabeza del cliente */
const ALIAS: Record<string, string> = { vw: 'volkswagen', chevy: 'chevrolet', mercedes: 'mercedes benz', '208': '208', c3: 'c 3', c4: 'c 4' };

/** ¿La unidad es lo que busca el cliente? Todas las palabras de "busca" tienen que aparecer en marca/modelo/versión. */
export function matchesSearch(v: Vehicle, s: WaitingSearch): boolean {
  const hay = ` ${norm(`${v.marca} ${v.modelo} ${v.version}`)} `;
  const hayCompact = hay.replace(/\s+/g, '');
  const words = norm(s.busca)
    .split(' ')
    .filter(Boolean)
    .map((w) => ALIAS[w] || w);
  if (!words.length) return false;
  const ok = words.every((w) => hay.includes(` ${w} `) || hay.includes(` ${w}`) || hayCompact.includes(w.replace(/\s+/g, '')));
  if (!ok) return false;
  if (s.anioDesde && Number(v.anio) < s.anioDesde) return false;
  if (s.precioHasta && v.precio && v.precio > s.precioHasta) return false;
  if (s.kmHasta && typeof v.kilometraje === 'number' && v.kilometraje > s.kmHasta) return false;
  if (s.caja && v.caja && v.caja !== s.caja) return false;
  return true;
}

/** Fecha en que la unidad apareció en el stock (PDF) o en la web */
const entryTime = (v: Vehicle) => Date.parse(v.fechaIncorporacion || '') || 0;

/** Coincidencias de todas las búsquedas activas con las unidades disponibles. */
export function findWaitingMatches(searches: WaitingSearch[], vehicles: Vehicle[]): WaitingMatch[] {
  const out: WaitingMatch[] = [];
  for (const s of searches) {
    if (s.estado !== 'activa') continue;
    const created = Date.parse(s.createdAt) || 0;
    const seen = new Set(s.vistas || []);
    for (const v of vehicles) {
      if (!matchesSearch(v, s)) continue;
      out.push({ search: s, vehicle: v, nueva: entryTime(v) >= created && !seen.has(normalizePatent(v.patente)) });
    }
  }
  return out;
}

/** Mensaje de WhatsApp para avisarle al cliente que entró la unidad */
export function waitingWhatsAppText(s: WaitingSearch, v: Vehicle): string {
  const first = (s.nombre || '').trim().split(/\s+/)[0] || '';
  const datos = [v.anio, typeof v.kilometraje === 'number' ? formatKm(v.kilometraje) : '', v.caja].filter(Boolean).join(' · ');
  let t = `Hola${first ? ` ${first}` : ''}! Te escribe ${ADVISOR_INFO.nombre}, de Autonet Neuquén. `;
  t += `Me pediste que te avise si entraba ${s.busca.trim()}: acaba de ingresar un ${v.marca} ${v.modelo} ${v.version}`.replace(/\s+/g, ' ').trim();
  t += datos ? ` (${datos})` : '';
  t += v.precio ? `, a ${formatCurrency(v.precio, v.moneda)}` : '';
  t += `. ¿Querés que te pase fotos o coordinamos para que lo veas?`;
  if (v.urlAutonetOriginal) t += `\n${v.urlAutonetOriginal}`;
  return t;
}

export function whatsappLink(telefono: string | undefined, text: string): string {
  return quoteService.buildWhatsAppLink(telefono, text) || `https://wa.me/?text=${encodeURIComponent(text)}`;
}

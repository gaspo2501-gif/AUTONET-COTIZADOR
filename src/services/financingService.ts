import { SyncedCollection } from './syncedCollection';

/**
 * ENTIDADES DE FINANCIACIÓN Y CÁLCULO DE ENTREGA MÍNIMA
 *
 * Entidades CON gastos (Santander, BBVA, Galicia):
 *   otorgamiento = monto a prestar × 4,83 %
 *   inscripción de prenda = (cuotas × valor de cuota) × 3 %
 *   entrega mínima = (auto + transferencia + otorgamiento + prenda) − monto prestado
 *
 * Entidades SIN gastos (BNA, BPN, Credinet):
 *   entrega mínima = (auto + transferencia) − monto prestado
 *
 * Si el cliente entrega un usado, el valor de toma se descuenta de la entrega mínima.
 *
 * Los porcentajes se editan por entidad en Configuración.
 */

export interface FinancingEntity {
  id: string;
  nombre: string;
  conGastos: boolean;
  /** % sobre el monto a prestar (ej. 4.83) */
  otorgamientoPct: number;
  /** % sobre cuotas × valor de cuota (ej. 3) */
  prendaPct: number;
  orden?: number;
  updatedAt?: string;
  deleted?: boolean;
}

export interface FinancingSettings {
  id: 'settings';
  /** Redondeo hacia arriba de la entrega mínima (0 = sin redondeo). */
  redondeoEntrega: number;
  updatedAt?: string;
  deleted?: boolean;
}

export const DEFAULT_ENTITIES: FinancingEntity[] = [
  { id: 'credinet', nombre: 'CREDINET', conGastos: false, otorgamientoPct: 0, prendaPct: 0, orden: 1 },
  { id: 'bna', nombre: 'BNA', conGastos: false, otorgamientoPct: 0, prendaPct: 0, orden: 2 },
  { id: 'bpn', nombre: 'BPN', conGastos: false, otorgamientoPct: 0, prendaPct: 0, orden: 3 },
  { id: 'santander', nombre: 'SANTANDER', conGastos: true, otorgamientoPct: 4.83, prendaPct: 3, orden: 4 },
  { id: 'bbva', nombre: 'BBVA', conGastos: true, otorgamientoPct: 4.83, prendaPct: 3, orden: 5 },
  { id: 'galicia', nombre: 'GALICIA', conGastos: true, otorgamientoPct: 4.83, prendaPct: 3, orden: 6 },
];

const DEFAULT_SETTINGS: FinancingSettings = { id: 'settings', redondeoEntrega: 10000 };

const entitiesStore = new SyncedCollection<FinancingEntity>('financingEntities', 'autonet_financing_entities_v1', {
  sort: (a, b) => (a.orden ?? 99) - (b.orden ?? 99),
});
const settingsStore = new SyncedCollection<FinancingSettings>('financingSettings', 'autonet_financing_settings_v1');

export interface FinancingInput {
  precioVehiculo: number;
  transferencia: number;
  montoPrestamo: number;
  cuotas?: number;
  valorCuota?: number;
  entity?: Pick<FinancingEntity, 'conGastos' | 'otorgamientoPct' | 'prendaPct'> | null;
  redondeo?: number;
  /** Valor de toma del usado que entrega el cliente: se descuenta de la entrega mínima. */
  tomaUsado?: number;
}

export interface FinancingResult {
  otorgamiento: number;
  prenda: number;
  gastosTotales: number;
  totalConGastos: number;
  entregaExacta: number;
  entregaMinima: number;
  /** Falta cuotas/valor de cuota para calcular la prenda en una entidad con gastos. */
  faltanDatosPrenda: boolean;
  /** El préstamo cubre todo: no hay entrega. */
  sinEntrega: boolean;
}

export function calcFinancing(i: FinancingInput): FinancingResult {
  const precio = Math.max(0, i.precioVehiculo || 0);
  const transf = Math.max(0, i.transferencia || 0);
  const monto = Math.max(0, i.montoPrestamo || 0);
  const cuotas = Math.max(0, i.cuotas || 0);
  const valorCuota = Math.max(0, i.valorCuota || 0);
  const conGastos = Boolean(i.entity?.conGastos);

  const otorgamiento = conGastos ? Math.round(monto * ((i.entity?.otorgamientoPct || 0) / 100)) : 0;
  const prenda = conGastos ? Math.round(cuotas * valorCuota * ((i.entity?.prendaPct || 0) / 100)) : 0;
  const gastosTotales = otorgamiento + prenda;
  const totalConGastos = precio + transf + gastosTotales;
  const toma = Math.max(0, i.tomaUsado || 0);
  const entregaExacta = totalConGastos - monto - toma;
  const step = i.redondeo && i.redondeo > 0 ? i.redondeo : 0;
  const entregaMinima = entregaExacta <= 0 ? 0 : step ? Math.ceil(entregaExacta / step) * step : entregaExacta;

  return {
    otorgamiento,
    prenda,
    gastosTotales,
    totalConGastos,
    entregaExacta,
    entregaMinima,
    faltanDatosPrenda: conGastos && monto > 0 && (cuotas <= 0 || valorCuota <= 0),
    sinEntrega: entregaExacta <= 0,
  };
}

export interface FinancingPartInput {
  montoPrestamo?: number;
  cuotas?: number;
  valorCuota?: number;
  entity?: Pick<FinancingEntity, 'conGastos' | 'otorgamientoPct' | 'prendaPct'> | null;
}

export interface FinancingMultiResult {
  /** Gastos de cada entidad, en el mismo orden */
  partes: { otorgamiento: number; prenda: number; faltanDatosPrenda: boolean }[];
  gastosTotales: number;
  totalConGastos: number;
  totalFinanciado: number;
  entregaExacta: number;
  entregaMinima: number;
  faltanDatosPrenda: boolean;
  sinEntrega: boolean;
}

/**
 * FINANCIACIÓN COMBINADA (ej. prendario Galicia + préstamo personal BNA).
 * Entrega = auto + transferencia + gastos de CADA entidad − suma de los capitales − usado.
 * Con una sola parte da exactamente lo mismo que calcFinancing.
 */
export function calcFinancingMulti(i: {
  precioVehiculo: number;
  transferencia: number;
  partes: FinancingPartInput[];
  redondeo?: number;
  tomaUsado?: number;
}): FinancingMultiResult {
  const partes = i.partes.map((p) => {
    const r = calcFinancing({ precioVehiculo: 0, transferencia: 0, montoPrestamo: p.montoPrestamo, cuotas: p.cuotas, valorCuota: p.valorCuota, entity: p.entity });
    return { otorgamiento: r.otorgamiento, prenda: r.prenda, faltanDatosPrenda: r.faltanDatosPrenda };
  });
  const gastosTotales = partes.reduce((a, p) => a + p.otorgamiento + p.prenda, 0);
  const totalFinanciado = i.partes.reduce((a, p) => a + Math.max(0, p.montoPrestamo || 0), 0);
  const totalConGastos = Math.max(0, i.precioVehiculo || 0) + Math.max(0, i.transferencia || 0) + gastosTotales;
  const entregaExacta = totalConGastos - totalFinanciado - Math.max(0, i.tomaUsado || 0);
  const step = i.redondeo && i.redondeo > 0 ? i.redondeo : 0;
  const entregaMinima = entregaExacta <= 0 ? 0 : step ? Math.ceil(entregaExacta / step) * step : entregaExacta;
  return {
    partes,
    gastosTotales,
    totalConGastos,
    totalFinanciado,
    entregaExacta,
    entregaMinima,
    faltanDatosPrenda: partes.some((p) => p.faltanDatosPrenda),
    sinEntrega: entregaExacta <= 0,
  };
}

/** Entidades de crédito PRENDARIO: no se pueden combinar dos sobre la misma unidad. */
export const PRENDARIO_NAMES = ['GALICIA', 'SANTANDER', 'BBVA', 'FRANCES', 'FRANCÉS', 'CREDINET'];
export const isPrendarioEntity = (nombre?: string) => {
  const e = String(nombre || '').toUpperCase();
  return PRENDARIO_NAMES.some((b) => e.includes(b));
};

const norm = (s: string) => s.trim().toUpperCase();

export const financingService = {
  getEntities(): FinancingEntity[] {
    const own = entitiesStore.getAll();
    return own.length ? own : DEFAULT_ENTITIES;
  },
  findEntity(nombre: string): FinancingEntity | undefined {
    const n = norm(nombre || '');
    return financingService.getEntities().find((e) => norm(e.nombre) === n);
  },
  subscribe(l: () => void): () => void {
    const a = entitiesStore.subscribe(() => l());
    const b = settingsStore.subscribe(() => l());
    return () => {
      a();
      b();
    };
  },
  saveEntity(e: FinancingEntity) {
    if (entitiesStore.getAll().length === 0) DEFAULT_ENTITIES.forEach((d) => d.id !== e.id && entitiesStore.upsert(d));
    entitiesStore.upsert({ ...e, nombre: norm(e.nombre) });
  },
  removeEntity(id: string) {
    if (entitiesStore.getAll().length === 0) DEFAULT_ENTITIES.forEach((d) => d.id !== id && entitiesStore.upsert(d));
    entitiesStore.remove(id);
  },
  resetEntities() {
    entitiesStore.getAll().forEach((e) => entitiesStore.remove(e.id));
  },
  getSettings(): FinancingSettings {
    return settingsStore.get('settings') || DEFAULT_SETTINGS;
  },
  saveSettings(s: Partial<FinancingSettings>) {
    settingsStore.upsert({ ...financingService.getSettings(), ...s, id: 'settings' });
  },
};

import React from 'react';
import { Search, Users, Hourglass, Plus, MessageCircle, Phone, FileText, Receipt, X, Check, ChevronRight, Trash2, IdCard, MapPin } from 'lucide-react';
import { Vehicle } from '../../types/stock';
import { CommercialBudget, quoteService, optionLabel, optionCapital } from '../../services/quoteService';
import { boletoHistoryService } from '../../services/boletoHistoryService';
import { waitingService, WaitingSearch, findWaitingMatches, matchesSearch, waitingWhatsAppText, whatsappLink } from '../../services/waitingService';
import { buildClients, Client, ClientEvent } from '../../services/clientsService';
import { formatCurrency } from '../../utils/formatters';
import { isAvailableVehicle } from '../../utils/stockSelectors';
import { normalizePatent } from '../../utils/vehicleIdentity';
import { EmptyState } from '../ui/EmptyState';
import { VehiclePhoto } from '../ui/VehiclePhoto';

interface ClientsViewProps {
  vehicles: Vehicle[];
  /** Unidades publicadas en la web que todavía no figuran en el PDF */
  webOnly: Vehicle[];
  budgets: CommercialBudget[];
  initialTab?: 'clientes' | 'espera';
  onOpenVehicle: (v: Vehicle) => void;
  onOpenBudget: (b: CommercialBudget) => void;
  onToast: (t: string, type?: 'success' | 'info' | 'warn') => void;
}

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' });
};
const money = (n: number) => (n > 0 ? new Intl.NumberFormat('es-AR').format(n) : '');
const num = (s: string) => {
  const d = s.replace(/\D/g, '');
  return d ? Number(d) : null;
};

const KIND_META: Record<ClientEvent['kind'], { label: string; icon: React.ReactNode; cls: string }> = {
  cotizacion: { label: 'Cotización', icon: <FileText className="w-3.5 h-3.5" />, cls: 'bg-blue-50 text-blue-700' },
  boleto: { label: 'Boleto', icon: <Receipt className="w-3.5 h-3.5" />, cls: 'bg-violet-50 text-violet-700' },
  venta: { label: 'Venta', icon: <Check className="w-3.5 h-3.5" />, cls: 'bg-emerald-50 text-emerald-700' },
  espera: { label: 'En espera', icon: <Hourglass className="w-3.5 h-3.5" />, cls: 'bg-amber-50 text-amber-700' },
};

/** CLIENTES: fichas armadas con lo que ya está guardado + clientes en espera de una unidad. */
export const ClientsView: React.FC<ClientsViewProps> = ({ vehicles, webOnly, budgets, initialTab = 'clientes', onOpenVehicle, onOpenBudget, onToast }) => {
  const [tab, setTab] = React.useState<'clientes' | 'espera'>(initialTab);
  const [boletos, setBoletos] = React.useState(() => boletoHistoryService.getAll());
  React.useEffect(() => boletoHistoryService.subscribe(setBoletos), []);
  const [searches, setSearches] = React.useState(() => waitingService.getAll());
  React.useEffect(() => waitingService.subscribe(setSearches), []);
  React.useEffect(() => setTab(initialTab), [initialTab]);

  const clients = React.useMemo(() => buildClients(budgets, boletos, vehicles, searches), [budgets, boletos, vehicles, searches]);
  const pool = React.useMemo(() => [...vehicles.filter(isAvailableVehicle), ...webOnly], [vehicles, webOnly]);
  const activeCount = searches.filter((s) => s.estado === 'activa').length;

  return (
    <div className="space-y-5">
      <div className="flex gap-1 border-b border-slate-200">
        {[
          { k: 'clientes' as const, label: 'Clientes', icon: <Users className="w-4 h-4" />, n: clients.length },
          { k: 'espera' as const, label: 'En espera de una unidad', icon: <Hourglass className="w-4 h-4" />, n: activeCount },
        ].map((t) => (
          <button
            key={t.k}
            type="button"
            id={`clientes-tab-${t.k}`}
            onClick={() => setTab(t.k)}
            className={`px-3 py-2.5 -mb-px border-b-2 text-[14px] font-semibold inline-flex items-center gap-2 ${tab === t.k ? 'border-brand-600 text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
          >
            {t.icon} {t.label}
            <span className="text-[12px] text-slate-400 tabular">{t.n}</span>
          </button>
        ))}
      </div>
      {tab === 'clientes' ? (
        <ClientsList clients={clients} vehicles={vehicles} onOpenVehicle={onOpenVehicle} onOpenBudget={onOpenBudget} onNewWaiting={() => setTab('espera')} />
      ) : (
        <WaitingPanel searches={searches} pool={pool} onOpenVehicle={onOpenVehicle} onToast={onToast} />
      )}
    </div>
  );
};

/* ===================== CLIENTES ===================== */

const ClientsList: React.FC<{
  clients: Client[];
  vehicles: Vehicle[];
  onOpenVehicle: (v: Vehicle) => void;
  onOpenBudget: (b: CommercialBudget) => void;
  onNewWaiting: () => void;
}> = ({ clients, vehicles, onOpenVehicle, onOpenBudget, onNewWaiting }) => {
  const [q, setQ] = React.useState('');
  const [selKey, setSelKey] = React.useState<string | null>(null);
  const filtered = React.useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return clients;
    const d = n.replace(/\D/g, '');
    return clients.filter(
      (c) =>
        c.nombre.toLowerCase().includes(n) ||
        (d.length >= 3 && (String(c.telefono || '').replace(/\D/g, '').includes(d) || String(c.dni || '').replace(/\D/g, '').includes(d))) ||
        c.eventos.some((e) => e.titulo.toLowerCase().includes(n) || normalizePatent(e.patente || '').toLowerCase().includes(n.replace(/\s/g, '')))
    );
  }, [clients, q]);
  const sel = clients.find((c) => c.key === selKey) || null;
  const byPlate = React.useMemo(() => new Map(vehicles.map((v) => [normalizePatent(v.patente), v])), [vehicles]);

  if (!clients.length)
    return (
      <EmptyState
        icon={<Users className="w-6 h-6" />}
        title="Todavía no hay clientes"
        description="Se arman solos con el nombre y teléfono que cargás en las cotizaciones, los boletos y los clientes en espera."
      />
    );

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] gap-5 items-start">
      <div className="space-y-3">
        <label className="flex items-center gap-2 h-11 px-3.5 rounded-xl border border-slate-200 bg-white">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            id="clientes-buscar"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nombre, teléfono, DNI, auto o patente…"
            className="flex-1 bg-transparent outline-none text-[14px]"
          />
        </label>
        <div className="autonet-card divide-y divide-slate-100 overflow-hidden">
          {filtered.slice(0, 200).map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => setSelKey(c.key)}
              className={`w-full text-left px-4 py-3 flex items-center gap-3 hover:bg-slate-50 ${selKey === c.key ? 'bg-slate-50' : ''}`}
            >
              <span className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 text-[13px] font-bold flex items-center justify-center shrink-0">
                {c.nombre
                  .split(' ')
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join('')}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] font-semibold text-slate-900 truncate">{c.nombre}</span>
                <span className="block text-[12px] text-slate-500 truncate">
                  {[c.cotizaciones ? `${c.cotizaciones} cotiz.` : '', c.compras ? `${c.compras} compra${c.compras > 1 ? 's' : ''}` : '', c.enEspera ? 'en espera' : '']
                    .filter(Boolean)
                    .join(' · ') || '—'}
                  {' · '}
                  {fmtDate(c.ultimaActividad)}
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-300" />
            </button>
          ))}
          {!filtered.length && <p className="px-4 py-6 text-[13px] text-slate-500 text-center">No hay clientes que coincidan.</p>}
        </div>
      </div>

      <div className="lg:sticky lg:top-4">
        {sel ? (
          <ClientCard client={sel} byPlate={byPlate} onClose={() => setSelKey(null)} onOpenVehicle={onOpenVehicle} onOpenBudget={onOpenBudget} />
        ) : (
          <div className="autonet-card p-6 text-center text-[13.5px] text-slate-500">
            Elegí un cliente para ver todo lo que le ofreciste: cotizaciones, boletos, compras y lo que está esperando.
            <div className="mt-3">
              <button type="button" onClick={onNewWaiting} className="btn btn-secondary">
                <Plus className="w-4 h-4" /> Anotar un cliente en espera
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const ClientCard: React.FC<{
  client: Client;
  byPlate: Map<string, Vehicle>;
  onClose: () => void;
  onOpenVehicle: (v: Vehicle) => void;
  onOpenBudget: (b: CommercialBudget) => void;
}> = ({ client: c, byPlate, onClose, onOpenVehicle, onOpenBudget }) => {
  const wa = quoteService.buildWhatsAppLink(c.telefono, `Hola ${c.nombre.split(' ')[0]}! `);
  return (
    <div className="autonet-card overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-[19px] font-bold text-slate-900 leading-tight">{c.nombre}</h2>
          <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-slate-600">
            {c.telefono && (
              <span className="inline-flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-slate-400" /> {c.telefono}
              </span>
            )}
            {c.dni && (
              <span className="inline-flex items-center gap-1">
                <IdCard className="w-3.5 h-3.5 text-slate-400" /> DNI {c.dni}
              </span>
            )}
            {(c.domicilio || c.localidad) && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400" /> {[c.domicilio, c.localidad].filter(Boolean).join(', ')}
              </span>
            )}
          </div>
        </div>
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-primary !bg-emerald-600 hover:!bg-emerald-700 shrink-0">
            <MessageCircle className="w-4 h-4" /> WhatsApp
          </a>
        )}
        <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 lg:hidden" aria-label="Cerrar">
          <X className="w-5 h-5" />
        </button>
      </div>
      <ol className="divide-y divide-slate-100">
        {c.eventos.map((e, i) => {
          const meta = KIND_META[e.kind];
          const v = e.patente ? byPlate.get(normalizePatent(e.patente)) : undefined;
          const b = e.budget;
          return (
            <li key={i} className="px-5 py-3.5">
              <div className="flex items-start gap-3">
                <span className={`mt-0.5 inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${meta.cls}`}>
                  {meta.icon} {meta.label}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold text-slate-900">{e.titulo}</div>
                  <div className="text-[12px] text-slate-500">
                    {fmtDate(e.fecha)}
                    {e.patente ? ` · ${e.patente}` : ''}
                  </div>
                  {b && (
                    <div className="mt-1.5 text-[12.5px] text-slate-700 space-y-0.5">
                      <div>
                        Precio <b className="tabular">{formatCurrency(b.precioVehiculo)}</b> · total con transferencia <b className="tabular">{formatCurrency(b.totalEstimado)}</b>
                      </div>
                      {b.tomaUsado && Number(b.tomaUsado.valor) > 0 && <div>Tomaba su usado en {formatCurrency(Number(b.tomaUsado.valor))}</div>}
                      {(b.financiacion?.opciones || [])
                        .filter((o) => optionCapital(o) > 0)
                        .map((o) => (
                          <div key={o.id}>
                            {optionLabel(o)}: financia <b className="tabular">{formatCurrency(optionCapital(o))}</b>
                            {o.entregaMinima !== undefined && (
                              <>
                                {' '}
                                · entrega <b className="tabular">{formatCurrency(o.entregaMinima)}</b>
                              </>
                            )}
                          </div>
                        ))}
                      {b.seguimiento?.nota && <div className="text-slate-500 italic">“{b.seguimiento.nota}”</div>}
                    </div>
                  )}
                  {!b && e.detalle && <div className="mt-1 text-[12.5px] text-slate-600">{e.detalle}</div>}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {b && (
                      <button type="button" onClick={() => onOpenBudget(b)} className="text-[12px] font-semibold text-blue-600 hover:underline">
                        Ver cotización
                      </button>
                    )}
                    {v && (
                      <button type="button" onClick={() => onOpenVehicle(v)} className="text-[12px] font-semibold text-blue-600 hover:underline">
                        Ver unidad {v.estado !== 'Disponible' ? `(${v.estado.toLowerCase()})` : ''}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};

/* ===================== EN ESPERA ===================== */

const EMPTY_FORM = { nombre: '', telefono: '', busca: '', anioDesde: '', precioHasta: '', kmHasta: '', caja: '' as '' | 'Manual' | 'Automática', notas: '' };

const WaitingPanel: React.FC<{
  searches: WaitingSearch[];
  pool: Vehicle[];
  onOpenVehicle: (v: Vehicle) => void;
  onToast: (t: string, type?: 'success' | 'info' | 'warn') => void;
}> = ({ searches, pool, onOpenVehicle, onToast }) => {
  const [form, setForm] = React.useState(EMPTY_FORM);
  const [editId, setEditId] = React.useState<string | null>(null);
  const [showClosed, setShowClosed] = React.useState(false);
  const set = (k: keyof typeof EMPTY_FORM, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const draft: WaitingSearch = {
    id: 'draft',
    nombre: form.nombre,
    busca: form.busca,
    anioDesde: num(form.anioDesde),
    precioHasta: num(form.precioHasta),
    kmHasta: num(form.kmHasta),
    caja: form.caja,
    createdAt: new Date().toISOString(),
    estado: 'activa',
  };
  const preview = form.busca.trim().length >= 2 ? pool.filter((v) => matchesSearch(v, draft)) : [];
  const matches = React.useMemo(() => findWaitingMatches(searches, pool), [searches, pool]);

  const save = () => {
    if (!form.nombre.trim() || !form.busca.trim()) {
      onToast('Poné el nombre del cliente y qué auto busca.', 'warn');
      return;
    }
    const prev = editId ? searches.find((s) => s.id === editId) : undefined;
    waitingService.save({
      ...(prev || {}),
      id: editId || undefined,
      nombre: form.nombre.trim(),
      telefono: form.telefono.trim() || undefined,
      busca: form.busca.trim(),
      anioDesde: num(form.anioDesde),
      precioHasta: num(form.precioHasta),
      kmHasta: num(form.kmHasta),
      caja: form.caja,
      notas: form.notas.trim() || undefined,
    });
    onToast(editId ? 'Búsqueda actualizada.' : `Listo: te aviso en Inicio cuando entre ${form.busca.trim()} para ${form.nombre.trim().split(' ')[0]}.`, 'success');
    setForm(EMPTY_FORM);
    setEditId(null);
  };
  const edit = (s: WaitingSearch) => {
    setEditId(s.id);
    setForm({
      nombre: s.nombre,
      telefono: s.telefono || '',
      busca: s.busca,
      anioDesde: s.anioDesde ? String(s.anioDesde) : '',
      precioHasta: s.precioHasta ? money(s.precioHasta) : '',
      kmHasta: s.kmHasta ? money(s.kmHasta) : '',
      caja: s.caja || '',
      notas: s.notas || '',
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const list = searches.filter((s) => (showClosed ? true : s.estado === 'activa'));
  const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-[14px]';

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-5 items-start">
      <div className="autonet-card p-5 space-y-3">
        <h2 className="text-[15px] font-bold text-slate-900">{editId ? 'Editar búsqueda' : 'Anotar cliente en espera'}</h2>
        <div className="grid sm:grid-cols-2 gap-2.5">
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">Cliente *</span>
            <input id="espera-nombre" className={input} value={form.nombre} onChange={(e) => set('nombre', e.target.value)} placeholder="Juan Pérez" />
          </label>
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">Teléfono</span>
            <input id="espera-telefono" className={input} inputMode="tel" value={form.telefono} onChange={(e) => set('telefono', e.target.value)} placeholder="299 4123456" />
          </label>
        </div>
        <label className="block">
          <span className="block text-[12px] font-semibold text-slate-600 mb-1">Qué busca *</span>
          <input id="espera-busca" className={input} value={form.busca} onChange={(e) => set('busca', e.target.value)} placeholder="Ej. Hilux · Amarok V6 · Cronos · C3 Aircross" />
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">Año desde</span>
            <input id="espera-anio" className={input} inputMode="numeric" value={form.anioDesde} onChange={(e) => set('anioDesde', e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="2019" />
          </label>
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">Precio hasta</span>
            <input id="espera-precio" className={input} inputMode="numeric" value={form.precioHasta} onChange={(e) => set('precioHasta', money(num(e.target.value) || 0))} placeholder="35.000.000" />
          </label>
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">Km hasta</span>
            <input className={input} inputMode="numeric" value={form.kmHasta} onChange={(e) => set('kmHasta', money(num(e.target.value) || 0))} placeholder="120.000" />
          </label>
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">Caja</span>
            <select className={input} value={form.caja} onChange={(e) => set('caja', e.target.value)}>
              <option value="">Cualquiera</option>
              <option value="Manual">Manual</option>
              <option value="Automática">Automática</option>
            </select>
          </label>
        </div>
        <label className="block">
          <span className="block text-[12px] font-semibold text-slate-600 mb-1">Notas</span>
          <input className={input} value={form.notas} onChange={(e) => set('notas', e.target.value)} placeholder="Ej. entrega un Gol 2015, prefiere blanca" />
        </label>
        {form.busca.trim().length >= 2 && (
          <p className="text-[12.5px] text-slate-600">
            {preview.length ? (
              <>
                Hoy ya hay <b>{preview.length}</b> en stock que coinciden ({preview
                  .slice(0, 3)
                  .map((v) => `${v.modelo} ${v.anio}`)
                  .join(', ')}
                {preview.length > 3 ? '…' : ''}). Igual te aviso cuando entre una nueva.
              </>
            ) : (
              'Hoy no hay ninguna en stock: te aviso en Inicio cuando entre.'
            )}
          </p>
        )}
        <div className="flex gap-2 pt-1">
          <button type="button" id="espera-guardar" onClick={save} className="btn btn-primary">
            <Check className="w-4 h-4" /> {editId ? 'Guardar cambios' : 'Anotar'}
          </button>
          {editId && (
            <button
              type="button"
              onClick={() => {
                setEditId(null);
                setForm(EMPTY_FORM);
              }}
              className="btn btn-secondary"
            >
              Cancelar
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[15px] font-bold text-slate-900">Clientes esperando</h2>
          <label className="text-[12.5px] text-slate-500 inline-flex items-center gap-1.5">
            <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> Ver cerradas
          </label>
        </div>
        {!list.length && <div className="autonet-card p-6 text-center text-[13.5px] text-slate-500">Todavía no anotaste a nadie.</div>}
        {list.map((s) => {
          const mine = matches.filter((m) => m.search.id === s.id);
          const nuevas = mine.filter((m) => m.nueva);
          return (
            <div key={s.id} className={`autonet-card p-4 ${s.estado === 'cerrada' ? 'opacity-60' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-bold text-slate-900">
                    {s.nombre} <span className="font-medium text-slate-500">busca</span> {s.busca}
                  </div>
                  <div className="text-[12.5px] text-slate-500">
                    {[s.anioDesde ? `desde ${s.anioDesde}` : '', s.precioHasta ? `hasta ${formatCurrency(s.precioHasta)}` : '', s.kmHasta ? `hasta ${money(s.kmHasta)} km` : '', s.caja || '', s.telefono || '']
                      .filter(Boolean)
                      .join(' · ')}
                    {' · anotado el '}
                    {fmtDate(s.createdAt)}
                  </div>
                  {s.notas && <div className="text-[12.5px] text-slate-600 mt-0.5">{s.notas}</div>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button type="button" onClick={() => edit(s)} className="text-[12px] font-semibold text-blue-600 hover:underline px-1">
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => waitingService.setEstado(s.id, s.estado === 'activa' ? 'cerrada' : 'activa')}
                    className="text-[12px] font-semibold text-slate-500 hover:underline px-1"
                    title={s.estado === 'activa' ? 'Ya compró o no le interesa más' : 'Volver a buscar'}
                  >
                    {s.estado === 'activa' ? 'Cerrar' : 'Reabrir'}
                  </button>
                  {s.estado === 'cerrada' && (
                    <button type="button" onClick={() => waitingService.remove(s.id)} className="p-1 text-slate-400 hover:text-red-600" aria-label="Borrar">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              {s.estado === 'activa' && mine.length > 0 && (
                <div className="mt-3 space-y-2">
                  {mine.slice(0, 6).map((m) => (
                    <WaitingMatchRow key={m.vehicle.patente} search={s} vehicle={m.vehicle} nueva={m.nueva} onOpenVehicle={onOpenVehicle} />
                  ))}
                  {nuevas.length === 0 && <p className="text-[12px] text-slate-500">Estas ya estaban en stock cuando lo anotaste.</p>}
                </div>
              )}
              {s.estado === 'activa' && mine.length === 0 && <p className="mt-2 text-[12.5px] text-slate-500">Por ahora no hay ninguna en stock.</p>}
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Una unidad que le sirve al cliente, con el WhatsApp listo. */
export const WaitingMatchRow: React.FC<{ search: WaitingSearch; vehicle: Vehicle; nueva?: boolean; onOpenVehicle: (v: Vehicle) => void }> = ({
  search: s,
  vehicle: v,
  nueva,
  onOpenVehicle,
}) => {
  const link = whatsappLink(s.telefono, waitingWhatsAppText(s, v));
  return (
    <div className={`flex items-center gap-3 rounded-xl border p-2 ${nueva ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200'}`}>
      <VehiclePhoto vehicle={v} className="w-20 h-14 shrink-0" rounded="rounded-lg" />
      <button type="button" onClick={() => onOpenVehicle(v)} className="min-w-0 flex-1 text-left">
        <div className="text-[13.5px] font-semibold text-slate-900 truncate">
          {nueva && <span className="text-[10.5px] font-bold text-emerald-700 mr-1.5">ENTRÓ</span>}
          {v.marca} {v.modelo} {v.anio}
        </div>
        <div className="text-[12px] text-slate-500 truncate">
          {v.version} · <b className="tabular text-slate-800">{formatCurrency(v.precio, v.moneda)}</b>
        </div>
      </button>
      <a
        href={link}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => waitingService.markSeen(s.id, v.patente)}
        className="btn btn-primary !bg-emerald-600 hover:!bg-emerald-700 !px-3 h-9 shrink-0"
        title={s.telefono ? `Mandarle a ${s.nombre}` : 'Abrir WhatsApp con el mensaje (sin número cargado)'}
      >
        <MessageCircle className="w-4 h-4" /> Avisar
      </a>
      {nueva && (
        <button type="button" onClick={() => waitingService.markSeen(s.id, v.patente)} className="p-1.5 text-slate-400 hover:text-slate-700" title="Descartar: no le sirve" aria-label="Descartar">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};



import React from 'react';
import { FileDown, Upload, ImageOff, Check } from 'lucide-react';
import { Vehicle } from '../../types/stock';
import { CommercialBudget } from '../../services/quoteService';
import { boletoHistoryService } from '../../services/boletoHistoryService';
import { fullSizePhoto, thumbPhoto, vehiclePhotos } from '../../services/photoShare';
import { buildProformaPdf, photoToJpeg, proformaFileName, proformaValores, numeroEnLetras } from '../../services/proformaPdf';

const CONTACTO_KEY = 'autonet_proforma_contacto_v1';
import { formatCurrency, formatKm } from '../../utils/formatters';
import { normalizePatent } from '../../utils/vehicleIdentity';

const todayAR = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};
const fmtDni = (s: string) => {
  const d = s.replace(/\D/g, '');
  return d ? Number(d).toLocaleString('es-AR') : '';
};
const money = (n: number) => (n > 0 ? new Intl.NumberFormat('es-AR').format(n) : '');

/**
 * PROFORMA BPN desde la unidad: toma los datos del cliente del boleto (o de la cotización)
 * y los de la unidad, y arma el PDF con el diseño de siempre.
 */
export const ProformaPanel: React.FC<{ vehicle: Vehicle; budget?: CommercialBudget | null; onToast: (t: string, type?: 'success' | 'info' | 'warn') => void }> = ({
  vehicle: v,
  budget,
  onToast,
}) => {
  const fromBoleto = React.useMemo(() => {
    const p = normalizePatent(v.patente);
    return boletoHistoryService.getAll().find((b) => normalizePatent(b.vehiculo.patente) === p);
  }, [v.patente]);
  const cl = fromBoleto?.data?.cliente;
  const [f, setF] = React.useState(() => ({
    nombre: (cl?.nombreCompleto || budget?.datosCliente?.nombre || v.clienteNombre || '').toUpperCase(),
    dni: fmtDni(cl?.dni || v.clienteDni || ''),
    domicilio: [cl?.direccion, cl?.localidad].filter(Boolean).join(', ').toUpperCase(),
    modelo: `${v.marca} ${v.modelo} ${v.version || ''}`.replace(/\s+/g, ' ').trim().toUpperCase(),
    anio: String(v.anio || ''),
    km: typeof v.kilometraje === 'number' ? formatKm(v.kilometraje) : '',
    color: v.color ? v.color.charAt(0).toUpperCase() + v.color.slice(1).toLowerCase() : fromBoleto?.data?.operacion?.color || '',
    combustible: v.combustible || '',
    transmision: v.caja || '',
    dominio: normalizePatent(v.patente),
    total: Number(fromBoleto?.data?.operacion?.precioVehiculo) || v.precio || 0,
    fecha: todayAR(),
  }));
  const set = (k: keyof typeof f, val: string | number) => setF((x) => ({ ...x, [k]: val }));
  // Pie de la proforma: datos del asesor que la emite (se pueden dejar recordados en este equipo)
  const [contacto, setContacto] = React.useState<{ nombre: string; telefono: string; recordar: boolean }>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(CONTACTO_KEY) || 'null');
      if (s && (s.nombre || s.telefono)) return { nombre: s.nombre || '', telefono: s.telefono || '', recordar: true };
    } catch {
      /* sin datos guardados */
    }
    return { nombre: '', telefono: '', recordar: false };
  });
  const [foto, setFoto] = React.useState<{ bytes: Uint8Array; type: 'jpg' } | null>(null);
  const [fotoUrl, setFotoUrl] = React.useState<string>('');
  const [fotoState, setFotoState] = React.useState<'cargando' | 'ok' | 'falta'>('cargando');
  const [busy, setBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);

  // Foto: se elige entre las que ya tiene la unidad (web o peritaje); si el navegador no deja usarla, se sube a mano
  const fotosUnidad = React.useMemo(() => vehiclePhotos(v), [v.fotoPrincipal, v.fotos]);
  const [fotoElegida, setFotoElegida] = React.useState<string>(() => fotosUnidad[0] || '');
  React.useEffect(() => {
    if (!fotosUnidad.includes(fotoElegida)) setFotoElegida(fotosUnidad[0] || '');
  }, [fotosUnidad]);
  React.useEffect(() => {
    if (!fotoElegida) {
      if (!foto) setFotoState('falta');
      return;
    }
    let alive = true;
    setFotoState('cargando');
    photoToJpeg(fullSizePhoto(fotoElegida)).then((r) => {
      if (!alive) return;
      if (r) {
        setFoto(r);
        setFotoUrl(fullSizePhoto(fotoElegida));
        setFotoState('ok');
      } else {
        setFoto(null);
        setFotoState('falta');
      }
    });
    return () => {
      alive = false;
    };
  }, [fotoElegida]);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const r = await photoToJpeg(file);
    if (r) {
      setFotoElegida('');
      setFoto(r);
      setFotoUrl(URL.createObjectURL(file));
      setFotoState('ok');
    } else onToast('No pude leer esa imagen.', 'warn');
  };

  const faltan = (['nombre', 'dni', 'domicilio', 'modelo', 'dominio'] as const).filter((k) => !String(f[k]).trim());
  const generar = async () => {
    if (faltan.length || !(f.total > 0)) {
      onToast('Completá nombre, DNI, domicilio y precio.', 'warn');
      return;
    }
    setBusy(true);
    try {
      try {
        if (contacto.recordar) localStorage.setItem(CONTACTO_KEY, JSON.stringify({ nombre: contacto.nombre.trim(), telefono: contacto.telefono.trim() }));
        else localStorage.removeItem(CONTACTO_KEY);
      } catch {
        /* sin almacenamiento: se usa igual para esta proforma */
      }
      const bytes = await buildProformaPdf({ ...f, foto, contactoNombre: contacto.nombre, contactoTelefono: contacto.telefono });
      const blob = new Blob([bytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = proformaFileName(f.nombre, `${v.marca} ${v.modelo}`, f.anio);
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      onToast('Proforma generada.', 'success');
    } catch (err) {
      onToast(`No se pudo generar la proforma: ${err instanceof Error ? err.message : 'error'}`, 'warn');
    } finally {
      setBusy(false);
    }
  };

  const { neto, iva } = proformaValores(f.total || 0);
  const input = 'w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-[14px]';
  const Field: React.FC<{ k: keyof typeof f; label: string; wide?: boolean; inputMode?: 'numeric' | 'text' }> = ({ k, label, wide, inputMode }) => (
    <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
      <span className="block text-[12px] font-semibold text-slate-600 mb-1">{label}</span>
      <input id={`proforma-${k}`} className={input} inputMode={inputMode} value={String(f[k])} onChange={(e) => set(k, e.target.value)} />
    </label>
  );

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-6 space-y-5">
      <div>
        <h2 className="text-[17px] font-bold text-slate-900">Factura proforma para el BPN</h2>
        <p className="text-[13px] text-slate-500">
          {fromBoleto ? 'Datos del cliente tomados del boleto de esta unidad. ' : budget?.datosCliente?.nombre ? 'Nombre tomado de la cotización. ' : ''}
          Revisá y completá lo que falte.
        </p>
      </div>

      <section className="autonet-card p-4 space-y-3">
        <h3 className="text-[13px] font-bold text-slate-800">Solicitante</h3>
        <div className="grid sm:grid-cols-2 gap-2.5">
          {Field({ k: 'nombre', label: 'Nombre y apellido', wide: true })}
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">DNI</span>
            <input id="proforma-dni" className={input} inputMode="numeric" value={f.dni} onChange={(e) => set('dni', fmtDni(e.target.value))} />
          </label>
          {Field({ k: 'fecha', label: 'Fecha' })}
          {Field({ k: 'domicilio', label: 'Domicilio (calle, número, localidad)', wide: true })}
        </div>
      </section>

      <section className="autonet-card p-4 space-y-3">
        <h3 className="text-[13px] font-bold text-slate-800">Contacto comercial (pie de la proforma)</h3>
        <div className="grid sm:grid-cols-2 gap-2.5">
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">Tu nombre y apellido</span>
            <input id="proforma-contacto-nombre" className={input} value={contacto.nombre} onChange={(e) => setContacto((c) => ({ ...c, nombre: e.target.value }))} placeholder="Ej. Juan Pérez" />
          </label>
          <label className="block">
            <span className="block text-[12px] font-semibold text-slate-600 mb-1">Tu teléfono</span>
            <input id="proforma-contacto-tel" className={input} inputMode="tel" value={contacto.telefono} onChange={(e) => setContacto((c) => ({ ...c, telefono: e.target.value }))} placeholder="Ej. 299 4123456" />
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-[13px] text-slate-700 cursor-pointer">
          <input id="proforma-contacto-recordar" type="checkbox" checked={contacto.recordar} onChange={(e) => setContacto((c) => ({ ...c, recordar: e.target.checked }))} className="w-4 h-4" />
          Recordar mis datos para las próximas proformas
        </label>
      </section>

      <section className="autonet-card p-4 space-y-3">
        <h3 className="text-[13px] font-bold text-slate-800">Unidad</h3>
        <div className="grid sm:grid-cols-[1fr_200px] gap-4">
          <div className="grid sm:grid-cols-2 gap-2.5">
            {Field({ k: 'modelo', label: 'Modelo (sin el año)', wide: true })}
            {Field({ k: 'anio', label: 'Año', inputMode: 'numeric' })}
            {Field({ k: 'km', label: 'Kilometraje' })}
            {Field({ k: 'color', label: 'Color' })}
            {Field({ k: 'dominio', label: 'Dominio' })}
            {Field({ k: 'combustible', label: 'Combustible' })}
            {Field({ k: 'transmision', label: 'Transmisión' })}
          </div>
          <div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 aspect-[4/3] overflow-hidden flex items-center justify-center">
              {fotoState === 'ok' && fotoUrl ? (
                <img src={fotoUrl} alt="" className="w-full h-full object-contain" />
              ) : (
                <span className="text-[12px] text-slate-500 text-center px-3 flex flex-col items-center gap-1">
                  <ImageOff className="w-5 h-5" />
                  {fotoState === 'cargando' ? 'Cargando foto…' : 'Sin foto: subila para la proforma'}
                </span>
              )}
            </div>
            {fotosUnidad.length > 1 && (
              <div className="mt-2">
                <span className="block text-[11.5px] font-semibold text-slate-600 mb-1">Elegí la foto ({fotosUnidad.length} disponibles)</span>
                <div className="grid grid-cols-4 gap-1 max-h-36 overflow-y-auto pr-0.5">
                  {fotosUnidad.map((u, i) => (
                    <button
                      key={u}
                      type="button"
                      id={`proforma-foto-${i}`}
                      onClick={() => setFotoElegida(u)}
                      aria-pressed={u === fotoElegida}
                      className={`aspect-[4/3] rounded overflow-hidden border-2 ${u === fotoElegida ? 'border-brand-600' : 'border-transparent opacity-70 hover:opacity-100'}`}
                    >
                      <img src={thumbPhoto(u)} alt={`Foto ${i + 1}`} loading="lazy" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
            <button type="button" onClick={() => fileRef.current?.click()} className="btn btn-secondary w-full mt-2 h-9">
              <Upload className="w-4 h-4" /> {fotoState === 'ok' ? 'Subir otra foto' : 'Subir foto'}
            </button>
          </div>
        </div>
      </section>

      <section className="autonet-card p-4 space-y-3">
        <h3 className="text-[13px] font-bold text-slate-800">Valores</h3>
        <label className="block max-w-xs">
          <span className="block text-[12px] font-semibold text-slate-600 mb-1">Precio de venta (total con IVA)</span>
          <input
            id="proforma-total"
            className={`${input} tabular font-bold`}
            inputMode="numeric"
            value={money(f.total)}
            onChange={(e) => set('total', Number(e.target.value.replace(/\D/g, '')) || 0)}
          />
        </label>
        {f.total > 0 && (
          <div className="text-[13px] text-slate-600 space-y-0.5">
            <div>
              Neto <b className="tabular">{formatCurrency(neto)}</b> · IVA 21% <b className="tabular">{formatCurrency(iva)}</b> · Total <b className="tabular">{formatCurrency(f.total)}</b>
            </div>
            <div className="text-[12px] text-slate-500">Pesos {numeroEnLetras(f.total).toLowerCase()}</div>
          </div>
        )}
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" id="btn-generar-proforma" onClick={generar} disabled={busy} className="btn btn-primary">
          {busy ? <Check className="w-4 h-4" /> : <FileDown className="w-4 h-4" />} Generar proforma PDF
        </button>
        {faltan.length > 0 && <span className="text-[12.5px] text-amber-700">Falta: {faltan.join(', ')}</span>}
      </div>
    </div>
  );
};

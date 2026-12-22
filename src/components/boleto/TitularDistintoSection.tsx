import React from 'react';
import { Users, Info } from 'lucide-react';
import { BoletoData, BoletoCliente } from '../../types/boleto';
import { ClienteFields } from './BoletoForm';
import { formatCurrency } from '../../utils/formatters';

const EMPTY: BoletoCliente = { nombreCompleto: '', condicionIVA: 'Consumidor Final' };

/** Suma de lo que financia el solicitante (financiaciones activas): es lo que transfiere a la empresa */
export const montoCesionSugerido = (data: BoletoData) =>
  (data.operacion.financiaciones || []).filter((f) => f.activo).reduce((a, f) => a + (Number(f.montoFinanciado) || 0), 0);

/**
 * CRÉDITO A NOMBRE DE OTRA PERSONA.
 * Al activarlo se piden los datos de quien saca el crédito: el cotizador arma su boleto (para el banco),
 * el del titular (para los papeles de la unidad) y la nota de cesión de fondos, todo junto para firmar.
 */
export const TitularDistintoSection: React.FC<{
  data: BoletoData;
  onChange: (updater: (prev: BoletoData) => BoletoData) => void;
}> = ({ data, onChange }) => {
  const td = data.titularDistinto;
  const activo = Boolean(td?.activo);
  const sugerido = montoCesionSugerido(data);

  const toggle = (on: boolean) =>
    onChange((prev) => ({
      ...prev,
      titularDistinto: { activo: on, solicitante: prev.titularDistinto?.solicitante || { ...EMPTY }, montoCesion: prev.titularDistinto?.montoCesion },
    }));
  const onField = (field: keyof BoletoCliente, value: string) =>
    onChange((prev) => {
      const sol = { ...(prev.titularDistinto?.solicitante || EMPTY), [field]: value };
      if (field === 'estadoCivil' && value !== 'CASADO/A') {
        sol.conyugeNombre = '';
        sol.conyugeDni = '';
      }
      return { ...prev, titularDistinto: { ...(prev.titularDistinto || { activo: true }), activo: true, solicitante: sol } };
    });
  const setMonto = (v: number | undefined) =>
    onChange((prev) => ({ ...prev, titularDistinto: { ...(prev.titularDistinto as NonNullable<BoletoData['titularDistinto']>), montoCesion: v } }));
  const copyDomicilio = () =>
    onChange((prev) => {
      const c = prev.cliente;
      const sol = { ...(prev.titularDistinto?.solicitante || EMPTY), direccion: c.direccion, localidad: c.localidad, provincia: c.provincia, codigoPostal: c.codigoPostal };
      return { ...prev, titularDistinto: { ...(prev.titularDistinto || { activo: true }), activo: true, solicitante: sol } };
    });

  return (
    <div className={`rounded-xl border p-4 ${activo ? 'border-violet-300 bg-violet-50/40' : 'border-slate-200 bg-white'}`}>
      <label className="flex items-start gap-3 cursor-pointer">
        <input id="boleto-titular-distinto" type="checkbox" checked={activo} onChange={(e) => toggle(e.target.checked)} className="mt-0.5 w-4 h-4 accent-violet-600" />
        <span>
          <span className="block text-[13px] font-bold text-slate-900 inline-flex items-center gap-1.5">
            <Users className="w-4 h-4 text-violet-600" /> El crédito lo saca otra persona (titular distinto)
          </span>
          <span className="block text-[11.5px] text-slate-500">
            Ej.: él saca el crédito y la unidad va a nombre de su pareja. Se arman los dos boletos y la nota de cesión de fondos, para firmar todo junto.
          </span>
        </span>
      </label>

      {activo && (
        <div className="mt-4 space-y-3">
          <div className="flex justify-end">
            <button type="button" onClick={copyDomicilio} className="text-[11.5px] font-semibold text-violet-700 hover:underline">
              Copiar el domicilio del titular
            </button>
          </div>
          <ClienteFields cliente={td?.solicitante || EMPTY} onField={onField} title="Quien saca el crédito (solicitante)" />

          <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-2">
            <div className="text-xs font-bold text-slate-900">Nota de cesión de fondos</div>
            <p className="text-[11.5px] text-slate-500 flex gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              La firma {td?.solicitante?.nombreCompleto || 'el solicitante'} y autoriza a imputar su transferencia a la unidad a nombre de{' '}
              {data.cliente.nombreCompleto || 'el titular'}
              {data.cliente.dni ? ` (DNI ${data.cliente.dni})` : ''}.
            </p>
            <label className="block max-w-xs">
              <span className="block text-[10px] font-bold text-slate-600 mb-1">Monto transferido</span>
              <input
                id="boleto-monto-cesion"
                type="text"
                inputMode="numeric"
                value={td?.montoCesion ? new Intl.NumberFormat('es-AR').format(td.montoCesion) : ''}
                placeholder={sugerido ? new Intl.NumberFormat('es-AR').format(sugerido) : 'Ej. 6.000.000'}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(/\D/g, ''));
                  setMonto(n > 0 ? n : undefined);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 tabular font-bold text-slate-900 text-sm"
              />
              {!td?.montoCesion && sugerido > 0 && (
                <span className="block text-[10.5px] text-slate-400 mt-1">Si lo dejás vacío va {formatCurrency(sugerido)} (lo que financia).</span>
              )}
            </label>
          </div>
        </div>
      )}
    </div>
  );
};

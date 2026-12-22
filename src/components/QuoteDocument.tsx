import React from 'react';
import { FinancingOption, TradeIn, hasTradeIn, tradeInLabel, optionGastos, optionParts, optionLabel } from '../services/quoteService';
import { Vehicle } from '../types/stock';
import { formatCurrency, formatKm } from '../utils/formatters';
import { ADVISOR_INFO } from '../constants/advisor';

export interface QuoteDocumentProps {
  vehicle: Vehicle;
  vehiclePrice: number;
  transferValue: number;
  total: number;
  financingOptions?: FinancingOption[];
  tradeIn?: TradeIn | null;
  quoteDate?: string;
  validUntil?: string;
  advisor?: { nombre: string; telefono: string; cargo?: string };
  clientName?: string;
  clientPhone?: string;
}

/**
 * DOCUMENTO DE PRESUPUESTO COMERCIAL EXCLUSIVO — AUTONET
 * 
 * Diseñado estrictamente para 1 SOLA HOJA A4 vertical.
 * Independiente de la interfaz interna de cotización.
 * Sin inputs, sin botones, sin fórmulas DNRPA internas, sin scroll containers.
 */
export const QuoteDocument: React.FC<QuoteDocumentProps> = ({
  vehicle,
  vehiclePrice,
  transferValue,
  total,
  financingOptions = [],
  tradeIn,
  quoteDate,
  validUntil,
  advisor = ADVISOR_INFO,
  clientName,
  clientPhone,
}) => {
  const formattedDate = React.useMemo(() => {
    if (!quoteDate) {
      const now = new Date();
      return now.toLocaleDateString('es-AR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      });
    }
    const d = new Date(quoteDate);
    return isNaN(d.getTime())
      ? quoteDate
      : d.toLocaleDateString('es-AR', {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
        });
  }, [quoteDate]);

  const vehicleTitle = `${vehicle.marca} ${vehicle.modelo} ${vehicle.version || ''}`.trim();
  const kmFormatted = formatKm(vehicle.kilometraje);

  return (
    <div 
      id="quote-document-a4" 
      className="budget-a4-sheet quote-document bg-white text-slate-900 font-sans w-[210mm] max-w-[210mm] h-[297mm] min-h-[297mm] max-h-[297mm] mx-auto p-[14mm] pb-[32mm] box-border relative flex flex-col shadow-xs print:shadow-none"
      style={{ width: '210mm', minHeight: '297mm', maxHeight: '297mm' }}
    >
      {/* 1. ENCABEZADO AUTONET */}
      <header className="budget-header border-b-2 border-slate-900 pb-4 mb-6 flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-3xl font-black tracking-tighter text-slate-950 font-sans">
              AUTONET
            </span>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-900 text-white tracking-widest uppercase">
              Usados Seleccionados
            </span>
          </div>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Concesionario Oficial • Neuquén y Río Negro
          </p>
        </div>

        <div className="text-right">
          <div className="text-sm font-black uppercase tracking-wider text-blue-700">
            PRESUPUESTO
          </div>
          <div className="text-xs text-slate-500 font-medium mt-0.5">
            Fecha: <strong className="text-slate-900">{formattedDate}</strong>
          </div>
          {clientName && (
            <div className="text-xs text-slate-600 mt-1">
              Cliente: <strong className="text-slate-900">{clientName}</strong>
              {clientPhone && <span className="text-slate-400"> ({clientPhone})</span>}
            </div>
          )}
        </div>
      </header>

      {/* 2. VEHÍCULO */}
      <section className="mb-6">
        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
          Vehículo
        </div>
        <div className="text-xl font-black text-slate-900 tracking-tight mb-2">
          {vehicleTitle}
        </div>
        
        <div className="grid grid-cols-3 gap-3 py-2.5 px-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs">
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">Año</span>
            <strong className="text-slate-800 text-sm">{vehicle.anio}</strong>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">Kilometraje</span>
            <strong className="text-slate-800 text-sm">{kmFormatted}</strong>
          </div>
          <div>
            <span className="text-slate-400 block text-[10px] uppercase font-bold">Patente</span>
            <strong className="font-mono text-slate-950 text-sm tracking-wider">{vehicle.patente}</strong>
          </div>
        </div>
      </section>

      {/* 3. DETALLE ECONÓMICO */}
      <section className="mb-6 border-t border-slate-200 pt-4">
        <div className="space-y-2 text-sm">
          <div className="flex items-center justify-between py-1 text-slate-700">
            <span className="font-medium">VALOR DEL VEHÍCULO</span>
            <strong className="font-mono text-base text-slate-900">
              {formatCurrency(vehiclePrice, vehicle.moneda || 'ARS')}
            </strong>
          </div>

          <div className="flex items-center justify-between py-1 text-slate-700">
            <span className="font-medium">VALOR DE TRANSFERENCIA (Estimado)</span>
            <strong className="font-mono text-base text-slate-800">
              {formatCurrency(transferValue, vehicle.moneda || 'ARS')}
            </strong>
          </div>

          <div className="flex items-center justify-between py-3 px-3.5 bg-blue-50 border border-blue-200 rounded-lg text-slate-900 mt-2">
            <div>
              <span className="font-black text-sm text-blue-900 uppercase tracking-tight block">
                TOTAL ESTIMADO
              </span>
              <span className="text-[10px] text-blue-700 font-medium">
                (Unidad + Transferencia estimada)
              </span>
            </div>
            <strong className="font-mono text-2xl font-black text-blue-900">
              {formatCurrency(total, vehicle.moneda || 'ARS')}
            </strong>
          </div>

          {hasTradeIn(tradeIn) && (
            <>
              <div className="flex items-center justify-between py-1 text-slate-700 mt-1">
                <span className="font-medium">{tradeInLabel(tradeIn)}</span>
                <strong className="font-mono text-base text-slate-900">− {formatCurrency(tradeIn.valor, vehicle.moneda || 'ARS')}</strong>
              </div>
              {(!financingOptions || financingOptions.length === 0) && (
                <div className="flex items-center justify-between py-1 text-slate-900">
                  <span className="font-bold">SALDO A ABONAR</span>
                  <strong className="font-mono text-lg font-black">{formatCurrency(Math.max(0, total - tradeIn.valor), vehicle.moneda || 'ARS')}</strong>
                </div>
              )}
            </>
          )}
        </div>
      </section>

      {/* 4. FINANCIACIÓN (SOLO SI EXISTE) */}
      {financingOptions && financingOptions.length > 0 && (
        <section className="mb-6 border-t border-slate-200 pt-4">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2.5">
            Alternativas de Financiación
          </div>

          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                  <th className="py-2 px-3">Entidad</th>
                  <th className="py-2 px-3 text-right">Capital financiado</th>
                  <th className="py-2 px-3">Plazo</th>
                  <th className="py-2 px-3 text-right">Gastos crédito</th>
                  <th className="py-2 px-3 text-right">Entrega mínima</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {financingOptions.map((opt, index) => {
                  const gastos = optionGastos(opt);
                  const parts = optionParts(opt);
                  return (
                    <tr key={index}>
                      <td className="py-2 px-3 font-bold text-slate-900">
                        {optionLabel(opt)}
                        {parts.length > 1 && <span className="block text-[10px] font-semibold text-slate-500">financiación combinada</span>}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-900">
                        {parts.map((p, i) => (
                          <span key={i} className="block">
                            {Number(p.montoFinanciado) > 0 ? formatCurrency(Number(p.montoFinanciado), vehicle.moneda || 'ARS') : '—'}
                            {parts.length > 1 && <span className="text-[10px] text-slate-500"> {p.entidad}</span>}
                          </span>
                        ))}
                      </td>
                      <td className="py-2 px-3">
                        {parts.map((p, i) => (
                          <span key={i} className="block">
                            {p.cuotas > 0 ? `${p.cuotas} cuotas` : '—'}
                            {p.cuotas > 0 && p.montoCuota > 0 && <span className="text-[10px] text-slate-500"> de {formatCurrency(p.montoCuota, vehicle.moneda || 'ARS')}</span>}
                          </span>
                        ))}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-700">
                        {parts.some((p) => p.conGastos) ? formatCurrency(gastos, vehicle.moneda || 'ARS') : 'Sin gastos'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-black text-slate-950">
                        {opt.entregaMinima !== undefined ? formatCurrency(opt.entregaMinima, vehicle.moneda || 'ARS') : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {financingOptions.some((o) => o.conGastos) && (
            <p className="mt-1.5 text-[10px] text-slate-500">
              Gastos crédito: otorgamiento sobre el monto prestado e inscripción de prenda sobre el total de cuotas, según la entidad.
            </p>
          )}
          {hasTradeIn(tradeIn) && (
            <p className="mt-1.5 text-[10px] text-slate-500">La entrega mínima ya descuenta el valor de toma del usado.</p>
          )}
        </section>
      )}

      {/* 5. CONDICIONES Y VALIDEZ */}
      <section className="mb-6 border-t border-slate-200 pt-3.5 text-xs text-slate-500 space-y-1">
        <p className="font-semibold text-slate-700">
          • Presupuesto válido por 24 horas.
        </p>
        <p>
          • Los valores informados son estimativos y pueden variar al momento de formalizar la operación según aranceles oficiales vigentes y disponibilidad de la unidad.
        </p>
      </section>

      {/* 6. FIRMA DEL ASESOR COMERCIAL */}
      <footer className="budget-footer border-t-2 border-slate-900 pt-3.5 absolute left-[14mm] right-[14mm] bottom-[12mm]">
        <div className="flex items-end justify-between">
          <div>
            <div className="font-bold text-sm text-slate-900">
              {advisor?.nombre || ADVISOR_INFO.nombre}
            </div>
            <div className="text-xs text-slate-600 font-medium">
              {(advisor as any)?.cargo || ADVISOR_INFO.cargo}
            </div>
            <div className="text-xs font-mono font-bold text-slate-800 mt-0.5">
              {advisor?.telefono || ADVISOR_INFO.telefono}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {ADVISOR_INFO.direccion}, {ADVISOR_INFO.ciudad}, {ADVISOR_INFO.provincia}, {ADVISOR_INFO.pais}
            </div>
          </div>

          <div className="text-right">
            <div className="text-[10px] text-slate-400 tracking-wider uppercase font-semibold">
              Autonet Usados Seleccionados
            </div>
            <div className="text-xs font-bold text-slate-700">
              www.autonet.com.ar
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

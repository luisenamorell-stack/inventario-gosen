import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  LayawayPaymentFrequency,
  LayawayPaymentRecord,
  LayawayRecord,
  PrinterPaperFormat,
  StoreSettings,
} from '../types';
import { escapeHtml } from './htmlSanitizer';

export interface LayawayScheduleInstallment {
  number: number;
  dueDate: string; // YYYY-MM-DD
  dueDateFormatted: string;
  amount: number;
  paidAmount: number;
  status: 'paid' | 'partial' | 'pending';
}

export interface LayawayLegalClause {
  number: string;
  title: string;
  body: string;
  highlight?: boolean;
}

export const LAYAWAY_LEGAL_CLAUSES: LayawayLegalClause[] = [
  {
    number: 'PRIMERA',
    title: 'OBJETO DEL CONTRATO Y RESERVA DE MERCANCÍA',
    body: 'Por medio del presente contrato de apartado con reserva de dominio y entrega diferida, EL ESTABLECIMIENTO se obliga a apartar y mantener bajo su custodia exclusiva los artículos detallados en el anexo de mercadería a favor de EL CLIENTE, por el plazo estipulado, sin que ello implique transferencia inmediata de propiedad ni de posesión física.',
  },
  {
    number: 'SEGUNDA',
    title: 'PRECIO, PRIMA INICIAL Y CALENDARIO DE PAGO',
    body: 'EL CLIENTE se obliga a cancelar el precio total pactado mediante una prima o abono inicial más las cuotas sucesivas en la periodicidad acordada (semanal, quincenal o mensual), en las fechas indicadas en el plan de pagos. El retraso injustificado no suspende ni prorroga automáticamente la fecha límite de cancelación total.',
  },
  {
    number: 'TERCERA',
    title: 'CONDICIÓN SUSPENSIVA DE ENTREGA Y PROPIEDAD',
    body: 'Queda expresamente convenido que la entrega material y la transmisión de propiedad de la mercancía quedan sujetas al pago íntegro del cien por ciento (100%) del valor pactado. EL CLIENTE no podrá exigir el retiro, préstamo, uso anticipado ni entrega parcial de los artículos mientras exista saldo pendiente, aun cuando fuere mínimo.',
  },
  {
    number: 'CUARTA',
    title: 'CLÁUSULA EXPRESA DE NO DEVOLUCIÓN NI REEMBOLSO DE SUMAS ABONADAS',
    highlight: true,
    body: 'EL CLIENTE DECLARA, RECONOCE Y ACEPTA DE MANERA LIBRE, INFORMADA E IRREVOCABLE QUE TODO DINERO ENTREGADO EN CONCEPTO DE PRIMA, ABONO INICIAL O CUOTAS SUBSECUENTES DE ESTE APARTADO NO ES REEMBOLSABLE NI SUJETO A DEVOLUCIÓN BAJO NINGUNA CIRCUNSTANCIA —YA SEA EN EFECTIVO, TRANSFERENCIA BANCARIA, CHEQUE O CUALQUIER OTRO MEDIO DE PAGO—, NI POR DESISTIMIENTO VOLUNTARIO, CAMBIO DE OPINIÓN, FALTA DE LIQUIDEZ O INCUMPLIMIENTO DEL PLAZO PACTADO. Dichas sumas se tienen desde ya como compensación convencional pactada (cláusula penal) a favor de EL ESTABLECIMIENTO por concepto de reserva exclusiva, inmovilización de inventario, gastos administrativos y pérdida de oportunidad comercial.',
  },
  {
    number: 'QUINTA',
    title: 'PERÍODO DE GRACIA, MORA Y RESOLUCIÓN POR INCUMPLIMIENTO',
    body: 'Llegada la fecha límite de pago sin que EL CLIENTE haya cubierto el saldo total, contará únicamente con el período de gracia expresamente indicado en este contrato. Transcurrido dicho plazo sin liquidación total, el contrato quedará resuelto de pleno derecho sin necesidad de requerimiento judicial adicional; EL ESTABLECIMIENTO quedará facultado para liberar la mercancía al inventario general y disponer de ella libremente, reteniendo en firme la totalidad de los abonos realizados conforme a la Cláusula Cuarta.',
  },
  {
    number: 'SEXTA',
    title: 'CONGELAMIENTO Y RESPETO DEL PRECIO PACTADO',
    body: 'Mientras el presente apartado permanezca vigente y dentro del plazo estipulado, EL ESTABLECIMIENTO se compromete a respetar y congelar el precio total acordado en este documento, aun cuando el artículo sufriere incrementos de precio en el mercado durante dicho período.',
  },
  {
    number: 'SÉPTIMA',
    title: 'CUSTODIA, INSPECCIÓN Y GARANTÍA COMERCIAL',
    body: 'EL ESTABLECIMIENTO conservará el artículo en condiciones adecuadas de almacenamiento hasta su retiro. Al completar el pago total y recibir el artículo, EL CLIENTE deberá revisarlo en el acto y firmar el comprobante de entrega conforme. En caso de que el producto cuente con garantía comercial aplicable, su plazo comenzará a correr únicamente a partir de la fecha efectiva de entrega física.',
  },
  {
    number: 'OCTAVA',
    title: 'CARÁCTER PERSONAL, INTRANSFERIBLE Y VALIDEZ DE COMPROBANTES',
    body: 'El presente apartado es estrictamente personal e intransferible, salvo autorización previa y por escrito de EL ESTABLECIMIENTO. Para acreditar abonos o retirar el artículo, únicamente tendrán validez los tickets o recibos oficiales emitidos por el sistema de EL ESTABLECIMIENTO, acompañados del documento de identificación oficial de EL CLIENTE.',
  },
  {
    number: 'NOVENA',
    title: 'ACEPTACIÓN EXPRESA, LEGISLACIÓN APLICABLE Y JURISDICCIÓN',
    body: 'Ambas partes declaran haber leído íntegramente el presente contrato, comprendiendo en particular el alcance y efectos jurídicos de la Cláusula Cuarta (No Devolución). Para todo lo no previsto se estará a lo dispuesto en la legislación civil y mercantil vigente de la República de Honduras, sometiéndose las partes a los juzgados y tribunales competentes del domicilio de EL ESTABLECIMIENTO.',
  },
];

export function formatCurrencyL(value: number): string {
  const num = Number(value) || 0;
  return `L ${num.toLocaleString('es-HN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function getFrequencyLabel(freq: LayawayPaymentFrequency): string {
  switch (freq) {
    case 'weekly':
      return 'Semanal';
    case 'biweekly':
      return 'Quincenal';
    case 'monthly':
      return 'Mensual';
  }
}

export function getPaymentMethodLabel(method: 'cash' | 'transfer' | 'card'): string {
  if (method === 'transfer') return 'Transferencia';
  if (method === 'card') return 'Tarjeta';
  return 'Efectivo';
}

export function toIsoDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShortDate(isoOrMs?: string | number): string {
  if (!isoOrMs) return '—';
  let dt: Date;
  if (typeof isoOrMs === 'number') {
    dt = new Date(isoOrMs);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(isoOrMs)) {
    const [y, m, d] = isoOrMs.split('-').map(Number);
    dt = new Date(y, m - 1, d);
  } else {
    dt = new Date(isoOrMs);
  }
  if (Number.isNaN(dt.getTime())) return String(isoOrMs);
  return dt.toLocaleDateString('es-HN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function addFrequencyToIsoDate(
  startIso: string,
  frequency: LayawayPaymentFrequency,
  steps: number
): string {
  const parts = /^\d{4}-\d{2}-\d{2}$/.test(startIso)
    ? startIso.split('-').map(Number)
    : (() => {
        const now = new Date();
        return [now.getFullYear(), now.getMonth() + 1, now.getDate()];
      })();
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  if (frequency === 'weekly') {
    dt.setDate(dt.getDate() + 7 * steps);
  } else if (frequency === 'biweekly') {
    dt.setDate(dt.getDate() + 15 * steps);
  } else {
    dt.setMonth(dt.getMonth() + steps);
  }
  return toIsoDateInput(dt);
}

export function buildLayawaySchedule(params: {
  startDate: string;
  frequency: LayawayPaymentFrequency;
  numberOfInstallments: number;
  totalAmount: number;
  initialDeposit: number;
  amountPaidSoFar?: number;
}): LayawayScheduleInstallment[] {
  const count = Math.max(1, Math.floor(params.numberOfInstallments || 1));
  const financed = Math.max(0, Number((params.totalAmount - params.initialDeposit).toFixed(2)));
  const baseQuota = Number((financed / count).toFixed(2));
  let paidAfterDeposit = Math.max(
    0,
    Number(((params.amountPaidSoFar ?? params.initialDeposit) - params.initialDeposit).toFixed(2))
  );

  const schedule: LayawayScheduleInstallment[] = [];
  let assigned = 0;

  for (let i = 1; i <= count; i++) {
    const isLast = i === count;
    const quota = isLast
      ? Math.max(0, Number((financed - assigned).toFixed(2)))
      : baseQuota;
    assigned = Number((assigned + quota).toFixed(2));

    let paidForThis = 0;
    let status: 'paid' | 'partial' | 'pending' = 'pending';
    if (quota <= 0.001) {
      status = 'paid';
    } else if (paidAfterDeposit >= quota - 0.01) {
      paidForThis = quota;
      paidAfterDeposit = Math.max(0, Number((paidAfterDeposit - quota).toFixed(2)));
      status = 'paid';
    } else if (paidAfterDeposit > 0.01) {
      paidForThis = paidAfterDeposit;
      paidAfterDeposit = 0;
      status = 'partial';
    }

    const dueDate = addFrequencyToIsoDate(params.startDate, params.frequency, i);
    schedule.push({
      number: i,
      dueDate,
      dueDateFormatted: formatShortDate(dueDate),
      amount: quota,
      paidAmount: paidForThis,
      status,
    });
  }

  return schedule;
}

export function computeNextUnpaidDueDate(layaway: LayawayRecord): string {
  if (layaway.balanceDue <= 0.01 || layaway.status !== 'active') {
    return layaway.dueDate;
  }
  const schedule = buildLayawaySchedule({
    startDate: layaway.startDate,
    frequency: layaway.frequency,
    numberOfInstallments: layaway.numberOfInstallments,
    totalAmount: layaway.totalAmount,
    initialDeposit: layaway.initialDeposit,
    amountPaidSoFar: layaway.amountPaid,
  });
  const nextPending = schedule.find((s) => s.status !== 'paid');
  return nextPending ? nextPending.dueDate : layaway.dueDate;
}

export function isLayawayOverdue(layaway: LayawayRecord): boolean {
  if (layaway.status !== 'active' || layaway.balanceDue <= 0.01) return false;
  if (!layaway.dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(layaway.dueDate)) return false;
  const [y, m, d] = layaway.dueDate.split('-').map(Number);
  const graceMs = Math.max(0, Number(layaway.graceDays) || 0) * 24 * 60 * 60 * 1000;
  const deadlineMs = new Date(y, m - 1, d, 23, 59, 59).getTime() + graceMs;
  return Date.now() > deadlineMs;
}

export function getLayawayStatusBadge(layaway: LayawayRecord): {
  label: string;
  className: string;
} {
  if (layaway.status === 'delivered') {
    return {
      label: 'Entregado',
      className:
        'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/70 dark:text-emerald-300 dark:border-emerald-800',
    };
  }
  if (layaway.status === 'paid') {
    return {
      label: 'Pagado 100% · Listo p/Retiro',
      className:
        'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/70 dark:text-indigo-300 dark:border-indigo-800',
    };
  }
  if (layaway.status === 'cancelled_forfeited') {
    return {
      label: 'Cancelado / Incumplido',
      className:
        'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
    };
  }
  if (isLayawayOverdue(layaway)) {
    return {
      label: 'Plazo Vencido',
      className:
        'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-300 dark:border-amber-800',
    };
  }
  return {
    label: 'Activo en Pagos',
    className:
      'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/70 dark:text-sky-300 dark:border-sky-800',
  };
}

export function buildLayawayContractHtml(
  layaway: LayawayRecord,
  storeSettings: StoreSettings
): string {
  const c = layaway.contract;
  const storeName = escapeHtml(c?.storeName || storeSettings.storeName || 'TIENDA');
  const storeRtn = escapeHtml(c?.storeRtn || storeSettings.storeRtn || '');
  const storePhone = escapeHtml(c?.storePhone || storeSettings.phone || '');
  const storeAddress = escapeHtml(c?.storeAddress || storeSettings.address || '');
  const customerName = escapeHtml(c?.customerName || layaway.customerName);
  const customerIdentity = escapeHtml(c?.customerIdentity || layaway.customerIdentity || 'No registrada');
  const customerPhone = escapeHtml(c?.customerPhone || layaway.customerPhone || 'No registrado');
  const customerAddress = escapeHtml(c?.customerAddress || layaway.customerAddress || 'No registrada');
  const signLocation = escapeHtml(c?.signLocation || storeSettings.address || 'Honduras');
  const signDate = escapeHtml(c?.signDate || formatShortDate(layaway.timestamp));
  const graceDays = Number(c?.graceDays ?? layaway.graceDays ?? 7);
  const freqLabel = getFrequencyLabel(layaway.frequency);

  const schedule = buildLayawaySchedule({
    startDate: layaway.startDate,
    frequency: layaway.frequency,
    numberOfInstallments: layaway.numberOfInstallments,
    totalAmount: layaway.totalAmount,
    initialDeposit: layaway.initialDeposit,
    amountPaidSoFar: layaway.amountPaid,
  });

  const itemsRows = layaway.items
    .map(
      (it, idx) => `
      <tr style="border-bottom:1px solid #cbd5e1;">
        <td style="padding:6px 8px;text-align:center;">${idx + 1}</td>
        <td style="padding:6px 8px;font-family:monospace;">${escapeHtml(it.code)}</td>
        <td style="padding:6px 8px;"><strong>${escapeHtml(it.name)}</strong>${
        it.size ? ` (${escapeHtml(it.size)})` : ''
      }${it.selectedColor ? ` • ${escapeHtml(it.selectedColor)}` : ''}</td>
        <td style="padding:6px 8px;text-align:center;font-weight:700;">${it.quantity}</td>
        <td style="padding:6px 8px;text-align:right;">${formatCurrencyL(it.price)}</td>
        <td style="padding:6px 8px;text-align:right;font-weight:700;">${formatCurrencyL(it.subtotal)}</td>
      </tr>`
    )
    .join('');

  const scheduleRows = schedule
    .map(
      (s) => `
      <tr style="border-bottom:1px solid #e2e8f0;">
        <td style="padding:5px 8px;text-align:center;font-weight:700;">Cuota ${s.number}</td>
        <td style="padding:5px 8px;text-align:center;">${escapeHtml(s.dueDateFormatted)}</td>
        <td style="padding:5px 8px;text-align:right;font-weight:700;">${formatCurrencyL(s.amount)}</td>
        <td style="padding:5px 8px;text-align:right;">${formatCurrencyL(s.paidAmount)}</td>
        <td style="padding:5px 8px;text-align:center;font-size:10px;font-weight:700;color:${
          s.status === 'paid' ? '#047857' : s.status === 'partial' ? '#b45309' : '#475569'
        };">${s.status === 'paid' ? 'PAGADA' : s.status === 'partial' ? 'PARCIAL' : 'PENDIENTE'}</td>
      </tr>`
    )
    .join('');

  const clausesHtml = LAYAWAY_LEGAL_CLAUSES.map((clause) => {
    if (clause.highlight) {
      return `
      <div style="margin:10px 0;padding:10px 12px;border:2px solid #b91c1c;background:#fef2f2;border-radius:6px;">
        <p style="margin:0 0 4px 0;font-size:11px;font-weight:900;color:#991b1b;letter-spacing:0.3px;">
          CLÁUSULA ${clause.number}: ${escapeHtml(clause.title)}
        </p>
        <p style="margin:0;font-size:10.5px;line-height:1.45;color:#7f1d1d;text-align:justify;font-weight:600;">
          ${escapeHtml(clause.body)}
        </p>
      </div>`;
    }
    return `
    <p style="margin:6px 0;font-size:10.5px;line-height:1.42;color:#1e293b;text-align:justify;">
      <strong style="color:#0f172a;">CLÁUSULA ${clause.number} (${escapeHtml(clause.title)}):</strong>
      ${escapeHtml(clause.body)}
    </p>`;
  }).join('');

  const custSigHtml = c?.customerSignatureDataUrl
    ? `<img src="${c.customerSignatureDataUrl}" alt="Firma Cliente" style="max-height:58px;max-width:210px;object-fit:contain;margin:0 auto 2px;display:block;" />`
    : `<div style="height:56px;"></div>`;

  const storeSigHtml = c?.storeSignatureDataUrl
    ? `<img src="${c.storeSignatureDataUrl}" alt="Firma Comercio" style="max-height:58px;max-width:210px;object-fit:contain;margin:0 auto 2px;display:block;" />`
    : `<div style="height:56px;"></div>`;

  return `
  <div style="font-family:Arial,Helvetica,sans-serif;color:#0f172a;padding:8px 12px;background:#ffffff;">
    <!-- Header -->
    <div style="border-bottom:2px solid #0f172a;padding-bottom:10px;margin-bottom:12px;display:flex;justify-content:space-between;align-items:flex-start;gap:12px;">
      <div>
        <h1 style="margin:0;font-size:18px;font-weight:900;letter-spacing:0.3px;">${storeName}</h1>
        ${storeRtn ? `<div style="font-size:10.5px;color:#334155;">RTN: ${storeRtn}</div>` : ''}
        ${storeAddress ? `<div style="font-size:10.5px;color:#334155;">${storeAddress}</div>` : ''}
        ${storePhone ? `<div style="font-size:10.5px;color:#334155;">Tel: ${storePhone}</div>` : ''}
      </div>
      <div style="text-align:right;">
        <div style="font-size:13px;font-weight:900;background:#0f172a;color:#ffffff;padding:4px 10px;border-radius:4px;display:inline-block;">
          CONTRATO DE APARTADO
        </div>
        <div style="font-size:12px;font-weight:900;color:#b91c1c;margin-top:4px;font-family:monospace;">
          N° ${escapeHtml(layaway.layawayNumber)}
        </div>
        <div style="font-size:10px;color:#475569;">Fecha de emisión: ${signDate}</div>
      </div>
    </div>

    <!-- Parties Summary -->
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:12px;">
      <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;background:#f8fafc;">
        <div style="font-size:10px;font-weight:900;text-transform:uppercase;color:#475569;margin-bottom:3px;">EL ESTABLECIMIENTO</div>
        <div style="font-size:11.5px;font-weight:800;">${storeName}</div>
        ${storeRtn ? `<div style="font-size:10px;">RTN: ${storeRtn}</div>` : ''}
        ${storeAddress ? `<div style="font-size:10px;">Dirección: ${storeAddress}</div>` : ''}
        ${storePhone ? `<div style="font-size:10px;">Tel: ${storePhone}</div>` : ''}
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:6px;padding:8px 10px;background:#f8fafc;">
        <div style="font-size:10px;font-weight:900;text-transform:uppercase;color:#475569;margin-bottom:3px;">EL CLIENTE (APARTADOR)</div>
        <div style="font-size:11.5px;font-weight:800;">${customerName}</div>
        <div style="font-size:10px;">Identidad / DNI: <strong>${customerIdentity}</strong></div>
        <div style="font-size:10px;">Teléfono: ${customerPhone}</div>
        <div style="font-size:10px;">Dirección: ${customerAddress}</div>
      </div>
    </div>

    <!-- Reserved Items -->
    <div style="margin-bottom:10px;">
      <div style="font-size:11px;font-weight:900;text-transform:uppercase;margin-bottom:4px;color:#0f172a;">
        1. DETALLE DE ARTÍCULO(S) APARTADO(S)
      </div>
      <table style="width:100%;border-collapse:collapse;border:1px solid #cbd5e1;font-size:10.5px;">
        <thead>
          <tr style="background:#f1f5f9;border-bottom:1px solid #94a3b8;">
            <th style="padding:5px 8px;text-align:center;">#</th>
            <th style="padding:5px 8px;text-align:left;">Código</th>
            <th style="padding:5px 8px;text-align:left;">Artículo</th>
            <th style="padding:5px 8px;text-align:center;">Cant.</th>
            <th style="padding:5px 8px;text-align:right;">Precio Unit.</th>
            <th style="padding:5px 8px;text-align:right;">Subtotal</th>
          </tr>
        </thead>
        <tbody>${itemsRows}</tbody>
      </table>
    </div>

    <!-- Financial Terms Grid -->
    <div style="display:grid;grid-template-columns:repeat(5, 1fr);gap:6px;margin-bottom:10px;font-size:10px;">
      <div style="border:1px solid #cbd5e1;border-radius:5px;padding:6px;text-align:center;background:#f8fafc;">
        <div style="color:#64748b;font-weight:700;">PRECIO TOTAL</div>
        <div style="font-size:12px;font-weight:900;">${formatCurrencyL(layaway.totalAmount)}</div>
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:5px;padding:6px;text-align:center;background:#f0fdf4;">
        <div style="color:#166534;font-weight:700;">PRIMA / PAGADO</div>
        <div style="font-size:12px;font-weight:900;color:#15803d;">${formatCurrencyL(layaway.amountPaid)}</div>
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:5px;padding:6px;text-align:center;background:#fefce8;">
        <div style="color:#854d0e;font-weight:700;">SALDO PENDIENTE</div>
        <div style="font-size:12px;font-weight:900;color:#a16207;">${formatCurrencyL(layaway.balanceDue)}</div>
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:5px;padding:6px;text-align:center;background:#f8fafc;">
        <div style="color:#64748b;font-weight:700;">PLAN ${escapeHtml(freqLabel.toUpperCase())}</div>
        <div style="font-size:11px;font-weight:900;">${layaway.numberOfInstallments} cuotas de ${formatCurrencyL(layaway.installmentAmount)}</div>
      </div>
      <div style="border:1px solid #cbd5e1;border-radius:5px;padding:6px;text-align:center;background:#fef2f2;">
        <div style="color:#991b1b;font-weight:700;">FECHA LÍMITE</div>
        <div style="font-size:11px;font-weight:900;color:#b91c1c;">${escapeHtml(formatShortDate(layaway.dueDate))}</div>
        <div style="font-size:9px;color:#7f1d1d;">+${graceDays} días gracia</div>
      </div>
    </div>

    <!-- Schedule -->
    <div style="margin-bottom:10px;">
      <div style="font-size:11px;font-weight:900;text-transform:uppercase;margin-bottom:4px;color:#0f172a;">
        2. CALENDARIO DE CUOTAS ESTIPULADAS (${escapeHtml(freqLabel.toUpperCase())})
      </div>
      <table style="width:100%;border-collapse:collapse;border:1px solid #cbd5e1;font-size:10px;">
        <thead>
          <tr style="background:#f1f5f9;border-bottom:1px solid #94a3b8;">
            <th style="padding:4px 8px;text-align:center;">Cuota</th>
            <th style="padding:4px 8px;text-align:center;">Fecha Sugerida</th>
            <th style="padding:4px 8px;text-align:right;">Monto Pactado</th>
            <th style="padding:4px 8px;text-align:right;">Abonado</th>
            <th style="padding:4px 8px;text-align:center;">Estado</th>
          </tr>
        </thead>
        <tbody>${scheduleRows}</tbody>
      </table>
    </div>

    <!-- Legal Clauses -->
    <div style="margin-top:10px;">
      <div style="font-size:11px;font-weight:900;text-transform:uppercase;margin-bottom:4px;border-bottom:1px solid #cbd5e1;padding-bottom:2px;color:#0f172a;">
        3. CLÁUSULAS Y CONDICIONES LEGALES DEL APARTADO
      </div>
      ${clausesHtml}
      ${
        c?.customNotes || layaway.notes
          ? `<p style="margin:6px 0;font-size:10px;color:#334155;"><strong>Observaciones adicionales:</strong> ${escapeHtml(
              c?.customNotes || layaway.notes || ''
            )}</p>`
          : ''
      }
    </div>

    <!-- Acceptance & Signatures -->
    <p style="margin:12px 0 8px;font-size:10px;color:#334155;text-align:center;">
      En fe de lo cual y en señal de conformidad, especialmente con la <strong>Cláusula Cuarta (No Devolución de Dinero Abonado)</strong>, firmamos en <strong>${signLocation}</strong>, a fecha <strong>${signDate}</strong>.
    </p>

    <div style="display:grid;grid-template-columns:1fr 1fr;gap:36px;margin-top:6px;page-break-inside:avoid;">
      <div style="text-align:center;">
        ${custSigHtml}
        <div style="border-top:1.5px solid #0f172a;padding-top:4px;font-size:10.5px;font-weight:900;">${customerName}</div>
        <div style="font-size:9.5px;color:#475569;">EL CLIENTE · ID: ${customerIdentity}</div>
        <div style="font-size:9px;color:#64748b;">Acepto Cláusula de No Devolución</div>
      </div>
      <div style="text-align:center;">
        ${storeSigHtml}
        <div style="border-top:1.5px solid #0f172a;padding-top:4px;font-size:10.5px;font-weight:900;">${storeName}</div>
        <div style="font-size:9.5px;color:#475569;">EL ESTABLECIMIENTO</div>
        <div style="font-size:9px;color:#64748b;">Sello y Firma Autorizada</div>
      </div>
    </div>
  </div>`;
}

export function buildLayawayTicketHtml(
  layaway: LayawayRecord,
  storeSettings: StoreSettings,
  payment?: LayawayPaymentRecord,
  format: PrinterPaperFormat = '80mm'
): string {
  const is58 = format === '58mm';
  const fontSize = is58 ? '10px' : '11px';
  const isDelivered = layaway.status === 'delivered';
  const isFullyPaid = layaway.balanceDue <= 0.01 || layaway.status === 'paid' || isDelivered;
  const titleLabel = isDelivered
    ? 'COMPROBANTE DE ENTREGA DE APARTADO'
    : payment
    ? payment.isInitialDeposit
      ? 'TICKET DE APERTURA DE APARTADO'
      : 'COMPROBANTE DE ABONO A APARTADO'
    : 'RESUMEN DE APARTADO';

  const itemsHtml = layaway.items
    .map(
      (it) => `
      <div style="display:flex;justify-content:space-between;gap:6px;font-size:${fontSize};margin:2px 0;">
        <span style="flex:1;"><strong>${it.quantity}x</strong> ${escapeHtml(it.name)}</span>
        <span style="white-space:nowrap;font-weight:700;">${formatCurrencyL(it.subtotal)}</span>
      </div>`
    )
    .join('');

  return `
  <div style="font-family:Courier New,monospace;font-size:${fontSize};color:#000;line-height:1.35;">
    <div style="text-align:center;margin-bottom:6px;">
      <div style="font-size:${is58 ? '13px' : '15px'};font-weight:900;">${escapeHtml(
    storeSettings.storeName || 'TIENDA'
  )}</div>
      ${
        storeSettings.address
          ? `<div style="font-size:9.5px;">${escapeHtml(storeSettings.address)}</div>`
          : ''
      }
      ${
        storeSettings.phone
          ? `<div style="font-size:9.5px;">Tel: ${escapeHtml(storeSettings.phone)}</div>`
          : ''
      }
      <div style="margin-top:4px;font-weight:900;border-top:1px dashed #000;border-bottom:1px dashed #000;padding:3px 0;">
        ${titleLabel}
      </div>
      <div style="font-weight:900;margin-top:3px;">N° APARTADO: ${escapeHtml(layaway.layawayNumber)}</div>
      ${
        payment
          ? `<div style="font-size:9.5px;">Recibo: ${escapeHtml(payment.receiptNumber)}</div>
             <div style="font-size:9.5px;">Fecha: ${escapeHtml(payment.date)}</div>`
          : `<div style="font-size:9.5px;">Fecha: ${escapeHtml(layaway.date)}</div>`
      }
    </div>

    ${
      isDelivered
        ? `<div style="text-align:center;border:2px solid #000;padding:4px;font-weight:900;margin:6px 0;">
             *** PAGADO Y ENTREGADO ***<br/>
             <span style="font-size:9px;font-weight:700;">${escapeHtml(layaway.deliveredDate || '')}</span>
           </div>`
        : isFullyPaid
        ? `<div style="text-align:center;border:2px solid #000;padding:4px;font-weight:900;margin:6px 0;">
             *** PAGADO 100% — LISTO P/RETIRO ***
           </div>`
        : ''
    }

    <div style="border-bottom:1px dashed #000;padding-bottom:4px;margin-bottom:4px;">
      <div><strong>Cliente:</strong> ${escapeHtml(layaway.customerName)}</div>
      <div><strong>Identidad:</strong> ${escapeHtml(layaway.customerIdentity || 'N/A')}</div>
      ${
        layaway.customerPhone
          ? `<div><strong>Tel:</strong> ${escapeHtml(layaway.customerPhone)}</div>`
          : ''
      }
      <div><strong>Plan:</strong> ${escapeHtml(getFrequencyLabel(layaway.frequency))} (${layaway.numberOfInstallments} cuotas)</div>
      <div><strong>Fecha límite:</strong> ${escapeHtml(formatShortDate(layaway.dueDate))}</div>
    </div>

    <div style="border-bottom:1px dashed #000;padding-bottom:4px;margin-bottom:4px;">
      <div style="font-weight:900;margin-bottom:2px;">ARTÍCULO(S) APARTADO(S):</div>
      ${itemsHtml}
    </div>

    <div style="border-bottom:1px dashed #000;padding-bottom:4px;margin-bottom:4px;">
      <div style="display:flex;justify-content:space-between;">
        <span>Total Apartado:</span><strong>${formatCurrencyL(layaway.totalAmount)}</strong>
      </div>
      ${
        payment
          ? `<div style="display:flex;justify-content:space-between;">
               <span>Saldo Anterior:</span><span>${formatCurrencyL(
                 payment.previousBalance ?? layaway.balanceDue + payment.amount
               )}</span>
             </div>
             <div style="display:flex;justify-content:space-between;font-weight:900;font-size:${
               is58 ? '11px' : '12px'
             };">
               <span>${payment.isInitialDeposit ? 'PRIMA HOY:' : 'ABONO HOY:'}</span>
               <span>${formatCurrencyL(payment.amount)}</span>
             </div>
             <div style="display:flex;justify-content:space-between;font-size:9.5px;">
               <span>Método:</span><span>${escapeHtml(getPaymentMethodLabel(payment.paymentMethod))}</span>
             </div>`
          : ''
      }
      <div style="display:flex;justify-content:space-between;">
        <span>Total Pagado:</span><strong>${formatCurrencyL(layaway.amountPaid)}</strong>
      </div>
      <div style="display:flex;justify-content:space-between;font-weight:900;font-size:${
        is58 ? '11.5px' : '12.5px'
      };margin-top:2px;">
        <span>SALDO PENDIENTE:</span><span>${formatCurrencyL(layaway.balanceDue)}</span>
      </div>
      ${
        layaway.balanceDue > 0.01
          ? `<div style="font-size:9.5px;margin-top:2px;">
               Próxima cuota: <strong>${escapeHtml(formatShortDate(layaway.nextPaymentDate))}</strong> (${formatCurrencyL(
              layaway.installmentAmount
            )})
             </div>`
          : ''
      }
    </div>

    <div style="border:1px solid #000;padding:4px;text-align:center;font-size:9px;font-weight:700;margin:6px 0;">
      AVISO IMPORTANTE:<br/>
      El artículo se entrega únicamente al cancelar el 100%.<br/>
      EL DINERO ABONADO NO ES REEMBOLSABLE NI SE DEVUELVE bajo ninguna circunstancia (Cláusula Cuarta del Contrato).
    </div>

    <div style="text-align:center;font-size:9px;margin-top:10px;">
      ____________________________<br/>
      Firma Cliente: ${escapeHtml(layaway.customerName)}
      <div style="margin-top:6px;">Conserve este ticket como comprobante oficial.</div>
    </div>
  </div>`;
}

export function downloadLayawayContractPdf(
  layaway: LayawayRecord,
  storeSettings: StoreSettings
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const c = layaway.contract;

  const storeName = c?.storeName || storeSettings.storeName || 'TIENDA';
  const storeRtn = c?.storeRtn || storeSettings.storeRtn || '';
  const storePhone = c?.storePhone || storeSettings.phone || '';
  const storeAddress = c?.storeAddress || storeSettings.address || '';
  const custName = c?.customerName || layaway.customerName;
  const custId = c?.customerIdentity || layaway.customerIdentity || 'No registrada';
  const custPhone = c?.customerPhone || layaway.customerPhone || 'No registrado';
  const custAddress = c?.customerAddress || layaway.customerAddress || 'No registrada';
  const signLocation = c?.signLocation || storeSettings.address || 'Honduras';
  const signDate = c?.signDate || formatShortDate(layaway.timestamp);
  const graceDays = Number(c?.graceDays ?? layaway.graceDays ?? 7);
  const freqLabel = getFrequencyLabel(layaway.frequency);

  let y = 14;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(storeName.toUpperCase(), margin, y);

  doc.setFillColor(15, 23, 42);
  doc.roundedRect(pageWidth - margin - 62, y - 5, 62, 8, 1.5, 1.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(9);
  doc.text('CONTRATO DE APARTADO', pageWidth - margin - 31, y + 0.5, { align: 'center' });

  y += 5;
  doc.setTextColor(51, 65, 85);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  if (storeRtn) {
    doc.text(`RTN: ${storeRtn}`, margin, y);
    y += 3.8;
  }
  if (storeAddress) {
    doc.text(storeAddress, margin, y);
    y += 3.8;
  }
  if (storePhone) {
    doc.text(`Tel: ${storePhone}`, margin, y);
  }

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(185, 28, 28);
  doc.setFontSize(10);
  doc.text(`N° ${layaway.layawayNumber}`, pageWidth - margin, 19.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.setFontSize(8);
  doc.text(`Fecha: ${signDate}`, pageWidth - margin, 23.5, { align: 'right' });

  y = Math.max(y + 4, 28);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // Parties box
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('EL ESTABLECIMIENTO:', margin, y);
  doc.text('EL CLIENTE (APARTADOR):', margin + contentWidth / 2 + 2, y);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(storeName, margin, y);
  doc.text(`${custName}`, margin + contentWidth / 2 + 2, y);
  y += 3.8;
  doc.text(storePhone ? `Tel: ${storePhone}` : '—', margin, y);
  doc.text(`Identidad: ${custId}`, margin + contentWidth / 2 + 2, y);
  y += 3.8;
  const addrWrap = doc.splitTextToSize(`Dir: ${custAddress}`, contentWidth / 2 - 4);
  doc.text(`Plan: ${freqLabel} (${layaway.numberOfInstallments} cuotas)`, margin, y);
  doc.text(addrWrap, margin + contentWidth / 2 + 2, y);
  y += Math.max(4, addrWrap.length * 3.6);
  doc.text(`Tel: ${custPhone}`, margin + contentWidth / 2 + 2, y);
  y += 5;

  // Items Table
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['#', 'Código', 'Artículo Apartado', 'Cant.', 'Precio Unit.', 'Subtotal']],
    body: layaway.items.map((it, idx) => [
      String(idx + 1),
      it.code,
      `${it.name}${it.size ? ` (${it.size})` : ''}`,
      String(it.quantity),
      formatCurrencyL(it.price),
      formatCurrencyL(it.subtotal),
    ]),
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { cellWidth: 24 },
      3: { halign: 'center', cellWidth: 14 },
      4: { halign: 'right', cellWidth: 28 },
      5: { halign: 'right', cellWidth: 28 },
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 18) + 4;

  // Summary strip
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.roundedRect(margin, y, contentWidth, 12, 1.5, 1.5, 'FD');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  const colW = contentWidth / 4;
  doc.text(`TOTAL: ${formatCurrencyL(layaway.totalAmount)}`, margin + 3, y + 5);
  doc.setTextColor(21, 128, 61);
  doc.text(`PAGADO: ${formatCurrencyL(layaway.amountPaid)}`, margin + colW + 2, y + 5);
  doc.setTextColor(161, 98, 7);
  doc.text(`SALDO: ${formatCurrencyL(layaway.balanceDue)}`, margin + colW * 2 + 2, y + 5);
  doc.setTextColor(185, 28, 28);
  doc.text(`VENCE: ${formatShortDate(layaway.dueDate)}`, margin + colW * 3 + 2, y + 5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Cuota ${freqLabel.toLowerCase()}: ${formatCurrencyL(layaway.installmentAmount)} (${layaway.numberOfInstallments} cuotas) • Días de gracia: ${graceDays} días`,
    margin + 3,
    y + 9.5
  );
  y += 16;

  // Schedule Table
  const schedule = buildLayawaySchedule({
    startDate: layaway.startDate,
    frequency: layaway.frequency,
    numberOfInstallments: layaway.numberOfInstallments,
    totalAmount: layaway.totalAmount,
    initialDeposit: layaway.initialDeposit,
    amountPaidSoFar: layaway.amountPaid,
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [['Cuota', 'Fecha Sugerida', 'Monto Pactado', 'Abonado', 'Estado']],
    body: schedule.map((s) => [
      `Cuota ${s.number}`,
      s.dueDateFormatted,
      formatCurrencyL(s.amount),
      formatCurrencyL(s.paidAmount),
      s.status === 'paid' ? 'PAGADA' : s.status === 'partial' ? 'PARCIAL' : 'PENDIENTE',
    ]),
    styles: { fontSize: 7.5, cellPadding: 1.6 },
    headStyles: { fillColor: [51, 65, 85], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'center' },
      1: { halign: 'center' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'center' },
    },
  });

  y = ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 20) + 5;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 14) {
      doc.addPage();
      y = 14;
    }
  };

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  ensureSpace(10);
  doc.text('CLÁUSULAS Y CONDICIONES LEGALES DEL APARTADO', margin, y);
  y += 4.5;

  LAYAWAY_LEGAL_CLAUSES.forEach((clause) => {
    const text = `CLÁUSULA ${clause.number} (${clause.title}): ${clause.body}`;
    doc.setFont('helvetica', clause.highlight ? 'bold' : 'normal');
    doc.setFontSize(clause.highlight ? 7.8 : 7.5);
    const wrapped = doc.splitTextToSize(text, contentWidth - (clause.highlight ? 6 : 0));
    const blockH = wrapped.length * 3.45 + (clause.highlight ? 6 : 2.2);
    ensureSpace(blockH);

    if (clause.highlight) {
      doc.setFillColor(254, 242, 242);
      doc.setDrawColor(185, 28, 28);
      doc.setLineWidth(0.5);
      doc.roundedRect(margin, y - 2, contentWidth, blockH, 1.5, 1.5, 'FD');
      doc.setTextColor(127, 29, 29);
      doc.text(wrapped, margin + 3, y + 2);
      y += blockH + 2.5;
    } else {
      doc.setTextColor(30, 41, 59);
      doc.text(wrapped, margin, y);
      y += blockH;
    }
  });

  if (c?.customNotes || layaway.notes) {
    const extra = doc.splitTextToSize(
      `Observaciones: ${c?.customNotes || layaway.notes || ''}`,
      contentWidth
    );
    ensureSpace(extra.length * 3.5 + 4);
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(extra, margin, y);
    y += extra.length * 3.5 + 3;
  }

  ensureSpace(34);
  y += 4;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(51, 65, 85);
  doc.text(
    `Firmado en ${signLocation}, el ${signDate}. Ambas partes aceptan expresamente la Cláusula Cuarta (No Devolución).`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  y += 16;

  if (c?.customerSignatureDataUrl) {
    try {
      doc.addImage(c.customerSignatureDataUrl, 'PNG', margin + 15, y - 14, 48, 13);
    } catch {}
  }
  if (c?.storeSignatureDataUrl) {
    try {
      doc.addImage(c.storeSignatureDataUrl, 'PNG', pageWidth - margin - 63, y - 14, 48, 13);
    } catch {}
  }

  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.line(margin + 10, y, margin + 78, y);
  doc.line(pageWidth - margin - 78, y, pageWidth - margin - 10, y);
  y += 3.8;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(custName, margin + 44, y, { align: 'center' });
  doc.text(storeName, pageWidth - margin - 44, y, { align: 'center' });
  y += 3.5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(`EL CLIENTE · ID: ${custId}`, margin + 44, y, { align: 'center' });
  doc.text('EL ESTABLECIMIENTO', pageWidth - margin - 44, y, { align: 'center' });

  doc.save(`Contrato_Apartado_${layaway.layawayNumber}.pdf`);
}

export function buildLayawayWhatsAppUrl(
  layaway: LayawayRecord,
  storeSettings: StoreSettings,
  payment?: LayawayPaymentRecord
): string {
  const digits = (layaway.customerPhone || '').replace(/\D/g, '');
  const waPhone =
    digits.length === 8 ? `504${digits}` : digits.length >= 10 ? digits : '';
  const itemsText = layaway.items
    .map((it) => `• ${it.quantity}x ${it.name} (${formatCurrencyL(it.subtotal)})`)
    .join('\n');

  let msg = `*${(storeSettings.storeName || 'TIENDA').toUpperCase()}*\n`;
  msg += `📦 *COMPROBANTE DE APARTADO ${layaway.layawayNumber}*\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `👤 *Cliente:* ${layaway.customerName}\n`;
  if (layaway.customerIdentity) {
    msg += `🪪 *Identidad:* ${layaway.customerIdentity}\n`;
  }
  msg += `📅 *Plan:* ${getFrequencyLabel(layaway.frequency)} (${layaway.numberOfInstallments} cuotas)\n`;
  msg += `⏰ *Fecha límite:* ${formatShortDate(layaway.dueDate)}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `🛍️ *Artículo(s) Apartado(s):*\n${itemsText}\n`;
  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `💰 *Total:* ${formatCurrencyL(layaway.totalAmount)}\n`;
  if (payment) {
    msg += `✅ *${payment.isInitialDeposit ? 'Prima hoy' : 'Abono hoy'}:* ${formatCurrencyL(
      payment.amount
    )} (${getPaymentMethodLabel(payment.paymentMethod)})\n`;
  }
  msg += `📊 *Total pagado:* ${formatCurrencyL(layaway.amountPaid)}\n`;
  msg += `🧾 *Saldo pendiente:* *${formatCurrencyL(layaway.balanceDue)}*\n`;
  if (layaway.balanceDue > 0.01) {
    msg += `📆 *Próxima cuota:* ${formatShortDate(layaway.nextPaymentDate)} (${formatCurrencyL(
      layaway.installmentAmount
    )})\n`;
  } else if (layaway.status === 'delivered') {
    msg += `✅ *ESTADO: PAGADO 100% Y ENTREGADO*\n`;
  } else {
    msg += `🎉 *ESTADO: PAGADO 100% — YA PUEDE RETIRAR SU ARTÍCULO*\n`;
  }
  msg += `━━━━━━━━━━━━━━━━━━━━\n`;
  msg += `⚠️ *IMPORTANTE:* El artículo se entrega únicamente al cancelar el 100%. Todo dinero abonado en el apartado *NO ES REEMBOLSABLE* bajo ninguna circunstancia (Cláusula Cuarta del Contrato).`;

  const encoded = encodeURIComponent(msg);
  return waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}

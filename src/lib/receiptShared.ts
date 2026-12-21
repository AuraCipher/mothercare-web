/**
 * Shared receipt chrome — used by single-student (collection) and family receipts
 * so both templates look identical in header, summary, signatures, tear-off, etc.
 */

const ONES = ['Zero','One','Two','Three','Four','Five','Six','Seven','Eight','Nine','Ten','Eleven','Twelve','Thirteen','Fourteen','Fifteen','Sixteen','Seventeen','Eighteen','Nineteen'];
const TENS = ['','','Twenty','Thirty','Forty','Fifty','Sixty','Seventy','Eighty','Ninety'];

function numberToWords(n: number): string {
  if (n === 0) return 'Zero';
  const convert = (num: number): string => {
    if (num < 20) return ONES[num];
    if (num < 100) return TENS[Math.floor(num / 10)] + (num % 10 ? ' ' + ONES[num % 10] : '');
    if (num < 1000) return ONES[Math.floor(num / 100)] + ' Hundred' + (num % 100 ? ' and ' + convert(num % 100) : '');
    if (num < 100000) return convert(Math.floor(num / 1000)) + ' Thousand' + (num % 1000 ? ' ' + convert(num % 1000) : '');
    if (num < 10000000) return convert(Math.floor(num / 100000)) + ' Lakh' + (num % 100000 ? ' ' + convert(num % 100000) : '');
    return convert(Math.floor(num / 10000000)) + ' Crore' + (num % 10000000 ? ' ' + convert(num % 10000000) : '');
  };
  return convert(n);
}

export function amountInWords(paise: number): string {
  const rupees = Math.floor(paise / 100);
  const remaining = paise % 100;
  let result = numberToWords(rupees) + ' Rupees';
  if (remaining > 0) result += ' and ' + numberToWords(remaining) + ' Paisa';
  return result + ' Only';
}

export type ReceiptLine = {
  name: string;
  dueBeforePaise: number;
  paidPaise: number;
  remainingPaise: number;
};

export type ReceiptTemplateType = 'FIRST' | 'ARREARS' | 'CONTINUATION';

/**
 * Monochrome receipt chrome.
 * Black ink on white paper only — no chromatic colors, no tinted backgrounds.
 * Every rule is safe with "print background graphics" turned off.
 */
export const RECEIPT_STYLES = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    color: #000;
    padding: 0;
    background: #fff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .receipt { max-width: 820px; margin: 0 auto; padding: 10px; background: #fff; color: #000; }

  .header { text-align: center; padding-bottom: 8px; border-bottom: 3px double #000; margin-bottom: 8px; }
  .header h1 { font-size: 18px; font-weight: 700; color: #000; letter-spacing: 1px; text-transform: uppercase; }
  .header .sub { font-size: 10px; color: #000; margin-top: 2px; }
  .header .contact { font-size: 9px; color: #000; margin-top: 1px; }

  .meta-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; padding: 2px 0; background: #fff; border: 0; font-size: 11px; color: #000; }
  .meta-row strong { color: #000; font-size: 12px; }

  .info-grid { display: grid; gap: 6px; margin-bottom: 8px; }
  .info-grid.cols-2 { grid-template-columns: 1fr 1fr; }
  .info-grid.cols-3 { grid-template-columns: 1fr 1fr 1fr; }
  .info-card { padding: 0; background: #fff; border: 0; border-radius: 0; }
  .info-card .label { font-size: 8px; text-transform: uppercase; letter-spacing: 1px; color: #000; margin-bottom: 0; }
  .info-card .value { font-size: 11px; color: #000; font-weight: 500; }

  .section-title { font-size: 12px; font-weight: 700; color: #000; margin-bottom: 4px; margin-top: 8px; padding-bottom: 2px; border-bottom: 1px solid #000; }
  .section-title:first-of-type { margin-top: 0; }
  .section-title .months-badge { font-size: 9px; font-weight: 400; color: #000; margin-left: 6px; }
  .section-label { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: #000; margin: 6px 0 4px; }
  .section-label:first-child { margin-top: 0; }

  table { width: 100%; border-collapse: collapse; margin-bottom: 4px; font-size: 11px; }
  thead th { background: #fff; color: #000; border-top: 1px solid #000; border-bottom: 2px solid #000; padding: 4px 8px; text-align: left; font-weight: 700; font-size: 9px; text-transform: uppercase; letter-spacing: 0.5px; }
  th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }
  tbody td { padding: 3px 8px; color: #000; border-bottom: 1px solid #999; }
  tbody tr:nth-child(even) { background: #fff; }
  tbody .sub-extra td { color: #000; font-style: italic; }
  tbody .total-row td { padding: 4px 8px; font-weight: 700; color: #000; border-top: 2px solid #000; border-bottom: 2px solid #000; background: #fff; }
  .paid, .due, .rem { color: #000; }
  .rem { font-size: 11px; }

  .student-block { margin-bottom: 8px; border: 1px solid #000; border-radius: 2px; overflow: hidden; }
  .student-header { background: #fff; color: #000; border-bottom: 1px solid #000; padding: 5px 8px; font-size: 11px; font-weight: 700; display: flex; justify-content: space-between; }
  .student-body { padding: 6px 8px; }
  .student-total { display: flex; justify-content: space-between; padding: 4px 0 0; border-top: 1px dashed #000; font-size: 10px; font-weight: 700; color: #000; margin-top: 4px; }

  .summary-block { margin-top: 16px; padding: 14px 16px; background: #fff; border: 1px solid #000; border-radius: 2px; }
  .summary-row { display: flex; justify-content: space-between; align-items: center; padding: 6px 0; font-size: 12px; color: #000; }
  .summary-row .lbl { color: #000; text-transform: uppercase; letter-spacing: 0.5px; font-size: 11px; }
  .summary-row .val { font-size: 14px; font-weight: 700; color: #000; }
  .summary-row .val.green { color: #000; }
  .summary-row.total { font-size: 14px; font-weight: 700; border-top: 2px solid #000; margin-top: 8px; padding-top: 10px; }
  .summary-divider { height: 1px; background: #000; margin: 4px 0; }
  .words { font-size: 10px; color: #000; font-style: italic; margin-top: 6px; text-align: center; }

  .balance-block { margin: 12px 0 0; padding: 14px 16px; border: 1px solid #000; border-radius: 2px; background: #fff; }
  .balance-block.cleared, .balance-block.due { background: #fff; border: 1px solid #000; }
  .balance-block .balance-label { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 2px; color: #000; }
  .balance-block .balance-label.cleared-label, .balance-block .balance-label.due-label { color: #000; }
  .balance-block .balance-value { font-size: 20px; font-weight: 700; color: #000; }
  .balance-block .balance-value.cleared-val, .balance-block .balance-value.due-val { color: #000; }

  .pay-details { display: flex; gap: 20px; margin: 16px 0 0; font-size: 11px; color: #000; }
  .pay-details span strong { color: #000; }

  .signatures { display: flex; justify-content: space-between; margin-top: 8px; padding-top: 6px; border-top: 1px solid #000; }
  .signatures .sig-block { text-align: center; min-width: 150px; }
  .signatures .sig-block .line { border-top: 1px solid #000; width: 150px; margin: 12px auto 2px; }
  .signatures .sig-block .sig-label { font-size: 9px; color: #000; text-transform: uppercase; letter-spacing: 0.5px; }

  .tear-off { margin-top: 8px; border-top: 2px dashed #000; padding-top: 6px; display: flex; justify-content: space-between; align-items: center; }
  .tear-off .copy-label { font-size: 8px; text-transform: uppercase; letter-spacing: 1px; color: #000; }
  .tear-off .tear-receipt-no { font-size: 10px; font-weight: 700; color: #000; }
  .tear-off .barcode-wrap svg { max-width: 160px; height: auto; }

  .footer { text-align: center; margin-top: 6px; font-size: 8px; color: #000; border-top: 1px solid #000; padding-top: 6px; }
  .footer .thank { font-size: 10px; color: #000; font-weight: 700; margin-bottom: 2px; }

  @media print {
    body, .receipt, .header, .meta-row, .info-card, table, thead th, tbody td,
    .student-block, .student-header, .summary-block, .balance-block,
    .signatures, .tear-off, .footer {
      background: #fff !important;
      color: #000 !important;
      border-color: #000 !important;
    }
    @page { margin: 8mm; size: A4 portrait; }
    /* Single receipt is compact — keep each whole so two fit on one A4 sheet. */
    .single-receipt { page-break-inside: avoid; break-inside: avoid; }
    /* Family receipt may flow, but never split one student's block across pages. */
    .family-receipt { page-break-inside: auto; break-inside: auto; }
    .student-block { page-break-inside: avoid; break-inside: avoid; }
    .student-header { break-after: avoid; }
    .no-print { display: none; }
  }
`;

export function fmtPaise(paise: number): string {
  return (paise / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/** Normalize legacy snapshot shapes (amount / amountPaise) into ReceiptLine */
export function normalizeReceiptLine(item: any): ReceiptLine {
  const dueBeforePaise = item.dueBeforePaise ?? item.amountPaise ?? item.amount ?? 0;
  const paidPaise = item.paidPaise ?? 0;
  const remainingPaise = item.remainingPaise ?? Math.max(0, dueBeforePaise - paidPaise);
  return { name: item.name || 'Item', dueBeforePaise, paidPaise, remainingPaise };
}

/** Fixed school identity on every fee receipt — only the tagline varies by scenario. */
export function renderSchoolHeader(opts?: { tagline?: string }): string {
  const tagline = (opts?.tagline || '').trim();
  return `<div class="header">
    <h1>Mother Care School</h1>
    ${tagline ? `<div class="sub">${tagline}</div>` : ''}
  </div>`;
}

export function renderMetaRow(receiptNumber: string, date: string): string {
  return `<div class="meta-row">
    <div>Receipt #: <strong>${receiptNumber}</strong></div>
    <div>Date: <strong>${date}</strong></div>
  </div>`;
}

export function renderLineTable(lines: ReceiptLine[], showRemaining: boolean): string {
  if (lines.length === 0) return '';
  return `<table>
    <thead><tr>
      <th>Description</th>
      <th class="num">Due</th>
      <th class="num">Paid</th>
      ${showRemaining ? '<th class="num">Remaining</th>' : ''}
    </tr></thead>
    <tbody>
      ${lines.map(l => `<tr>
        <td>${l.name}</td>
        <td class="num">${fmtPaise(l.dueBeforePaise)}</td>
        <td class="num paid">${fmtPaise(l.paidPaise)}</td>
        ${showRemaining ? `<td class="num rem">${fmtPaise(l.remainingPaise)}</td>` : ''}
      </tr>`).join('')}
    </tbody>
  </table>`;
}

export function renderPreviousMonthsTable(
  months: { label: string; dueBeforePaise?: number; amountPaise?: number; paidPaise: number }[],
): string {
  if (months.length === 0) return '';
  return `<div class="section-title">Previous Months / Arrears</div>
    <table><thead><tr><th>Month</th><th class="num">Due</th><th class="num">Paid Now</th></tr></thead><tbody>
      ${months.map(m => {
        const due = m.dueBeforePaise ?? m.amountPaise ?? 0;
        return `<tr><td>${m.label}</td><td class="num">${fmtPaise(due)}</td><td class="num paid">${fmtPaise(m.paidPaise)}</td></tr>`;
      }).join('')}
    </tbody></table>`;
}

export function renderSummaryBlock(opts: {
  totalDuePaise: number;
  amountPaidPaise: number;
  balanceRemainingPaise: number;
  balanceLabel?: string;
  showAmountInWords?: boolean;
  allocationRows?: { label: string; amountPaise: number }[];
}): string {
  const cleared = opts.balanceRemainingPaise <= 0;
  const balanceLabel = opts.balanceLabel || 'Balance Remaining';
  let html = `<div class="summary-block">
    <div class="summary-row"><span class="lbl">Total Due (Before Payment)</span><span class="val">${fmtPaise(opts.totalDuePaise)} PKR</span></div>
    <div class="summary-divider"></div>
    <div class="summary-row"><span class="lbl">Amount Paid</span><span class="val green">— ${fmtPaise(opts.amountPaidPaise)} PKR</span></div>`;

  if (opts.allocationRows && opts.allocationRows.length > 0) {
    for (const a of opts.allocationRows) {
      html += `<div class="summary-row" style="padding:2px 0"><span class="lbl" style="font-size:10px">${a.label}</span><span class="val green" style="font-size:12px">${fmtPaise(a.amountPaise)}</span></div>`;
    }
  }

  html += `<div class="balance-block ${cleared ? 'cleared' : 'due'}">
      <div class="balance-label ${cleared ? 'cleared-label' : 'due-label'}">${balanceLabel}</div>
      <div class="balance-value ${cleared ? 'cleared-val' : 'due-val'}">
        ${cleared ? '✓ CLEARED' : fmtPaise(opts.balanceRemainingPaise) + ' PKR'}
      </div>
    </div>`;

  if (opts.showAmountInWords !== false) {
    html += `<div class="words">${amountInWords(opts.amountPaidPaise)}</div>`;
  }

  html += `</div>`;
  return html;
}

export function renderPayDetails(paymentMethod: string, reference?: string | null): string {
  return `<div class="pay-details">
    <span>Method: <strong>${paymentMethod}</strong></span>
    ${reference ? `<span>Ref #: <strong>${reference}</strong></span>` : ''}
  </div>`;
}

export function renderSignatures(): string {
  return `<div class="signatures">
    <div class="sig-block"><div class="line"></div><div class="sig-label">Received By</div></div>
    <div class="sig-block"><div class="line"></div><div class="sig-label">Authorized By</div></div>
  </div>`;
}

export function renderTearOff(receiptNumber: string, barcodeId: string, copyLabel = 'Student Copy'): string {
  return `<div class="tear-off">
    <div>
      <div class="copy-label">${copyLabel}</div>
      <div class="tear-receipt-no">${receiptNumber}</div>
    </div>
    <div class="barcode-wrap"><svg id="${barcodeId}"></svg></div>
  </div>`;
}

export function renderFooter(receiptNumber: string, printCount?: number): string {
  const printNote = printCount ? ` · Print #${printCount}` : '';
  return `<div class="footer">
    <div class="thank">Thank you for your payment</div>
    This is a computer-generated receipt. No signature is required. · ${receiptNumber}${printNote}
  </div>`;
}

export function barcodeScript(barcodeId: string, receiptNumber: string): string {
  const safeId = barcodeId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const safeNum = receiptNumber.replace(/"/g, '\\"');
  return `<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"></script>
<script>
  JsBarcode("#${safeId}", "${safeNum}", {
    format: "CODE128", width: 1.5, height: 40, displayValue: false,
    background: "transparent", lineColor: "#000000", margin: 0
  });
</script>`;
}

export const STUDENT_TEMPLATE_TITLES: Record<ReceiptTemplateType, string> = {
  FIRST: 'Fee Receipt — First Payment',
  ARREARS: 'Fee Receipt — Monthly & Arrears',
  CONTINUATION: 'Fee Receipt — Additional Payment',
};

export const FAMILY_TEMPLATE_TITLES: Record<ReceiptTemplateType, string> = {
  FIRST: 'Family Fee Receipt — First Payment',
  ARREARS: 'Family Fee Receipt — Monthly & Arrears',
  CONTINUATION: 'Family Fee Receipt — Additional Payment',
};

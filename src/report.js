// Word-document export: a one-page daily client status update built from live D1 data.
import {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType,
  ImageRun, AlignmentType, BorderStyle, ShadingType, VerticalAlign, TableLayoutType,
} from 'docx';

const ORANGE = 'C65A11', INK = '26221C', MUTED = '6E6659', LINE = 'D8D2C6', PAPER = 'F5F1E8';
const noBorder = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NB = { top: noBorder, bottom: noBorder, left: noBorder, right: noBorder,
             insideHorizontal: noBorder, insideVertical: noBorder };
const WLABEL = { sunny: 'Sunny', partly: 'Partly cloudy', cloudy: 'Overcast', rain: 'Rain', storm: 'Storm' };

const t = (text, opts = {}) => new TextRun({ text, font: 'Arial', size: 19, color: INK, ...opts });
const label = (text) => new Paragraph({ spacing: { before: 120, after: 40 },
  children: [t(text.toUpperCase(), { size: 13, bold: true, color: MUTED })] });

// minimal JPEG size reader (SOF markers) so photos keep their aspect ratio
function jpegDims(b) {
  if (b[0] !== 0xFF || b[1] !== 0xD8) return null;
  let o = 2;
  while (o + 9 < b.length) {
    if (b[o] !== 0xFF) { o++; continue; }
    const m = b[o + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC)
      return { h: (b[o + 5] << 8) | b[o + 6], w: (b[o + 7] << 8) | b[o + 8] };
    o += 2 + ((b[o + 2] << 8) | b[o + 3]);
  }
  return null;
}

const stat = (lab, val, sub, width) => new TableCell({
  width: { size: width, type: WidthType.DXA },
  shading: { type: ShadingType.CLEAR, fill: PAPER },
  margins: { top: 90, bottom: 90, left: 120, right: 80 },
  verticalAlign: VerticalAlign.CENTER,
  children: [
    new Paragraph({ spacing: { after: 20 }, children: [t(lab.toUpperCase(), { size: 12, bold: true, color: MUTED })] }),
    new Paragraph({ spacing: { after: 20 }, children: [t(val, { size: 24, bold: true, font: 'Courier New' })] }),
    new Paragraph({ children: [t(sub, { size: 14, color: MUTED })] }),
  ],
});

function photoCell(p) {
  const dims = jpegDims(p.bytes) || { w: 4, h: 3 };
  const scale = Math.min(255 / dims.w, 200 / dims.h);
  const kids = [
    new Paragraph({ children: [new ImageRun({ data: p.bytes, type: 'jpg',
      transformation: { width: Math.round(dims.w * scale), height: Math.round(dims.h * scale) } })] }),
    new Paragraph({ spacing: { before: 40 }, children: [t(p.caption, { size: 16, bold: true })] }),
  ];
  if (p.description) kids.push(new Paragraph({ children: [t(p.description, { size: 14, color: MUTED })] }));
  kids.push(new Paragraph({ children: [t(p.label, { size: 13, color: ORANGE, bold: true })] }));
  return new TableCell({ width: { size: 5256, type: WidthType.DXA },
    margins: { top: 40, bottom: 100, left: 40, right: 40 }, children: kids });
}

const fmt$ = (n) => '$' + Math.round(n).toLocaleString('en-US');

export function buildStatusDoc({ job, day, cum, totalDays, photos, preparedBy }) {
  const crew = JSON.parse(day.crew || '[]');
  const mats = (() => { try { return JSON.parse(day.materials || '[]'); } catch { return []; } })();
  const dt = new Date(day.d + 'T12:00:00');
  const dateLine = dt.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).toUpperCase();
  const pct = day.pct;
  const filled = Math.round(pct / 2.5), rest = 40 - filled;

  const children = [
    new Paragraph({
      border: { bottom: { style: BorderStyle.SINGLE, size: 24, color: ORANGE } },
      spacing: { after: 60 },
      children: [
        t('MAND ', { size: 34, bold: true }),
        t('RESTORATION', { size: 34, bold: true, color: ORANGE }),
        t('   DAILY CLIENT STATUS UPDATE', { size: 16, bold: true, color: MUTED }),
      ],
    }),
    new Paragraph({ spacing: { after: 160 }, children: [
      t(job.name + ' · ' + job.address, { size: 16, bold: true }),
      t('        Prepared by: ' + preparedBy, { size: 16, color: MUTED }),
    ] }),
    new Paragraph({ spacing: { after: 100 }, children: [
      t(dateLine, { size: 24, bold: true }),
      t('   —   Day ' + day.n + ' of ' + totalDays + '   ·   ' + day.phase, { size: 18, color: MUTED, bold: true }),
    ] }),
    new Table({
      width: { size: 10512, type: WidthType.DXA },
      columnWidths: [2102, 2102, 2102, 2103, 2103], borders: NB, layout: TableLayoutType.FIXED,
      rows: [new TableRow({ children: [
        stat('Weather', day.weather_hi + '°/' + day.weather_lo + '°F', WLABEL[day.weather_cond] || day.weather_cond, 2102),
        stat('Hours worked', day.hours + ' hrs', 'on site', 2102),
        stat('Crew on site', String(crew.length), 'names below', 2102),
        day.cost > 0 ? stat('Spent today', fmt$(day.cost), 'labor + materials', 2103)
                     : stat('Materials', String(mats.length), 'itemized below', 2103),
        stat('Job complete', pct + '%', 'estimated', 2103),
      ] })],
    }),
    new Paragraph({ spacing: { before: 80, after: 30 }, children: [
      t('OVERALL PROGRESS', { size: 12, bold: true, color: MUTED }),
      t('    ' + pct + '% complete · ' + (cum.c > 0 ? fmt$(cum.c) + ' and ' : '') + cum.h + ' crew-hours over ' + cum.n + ' logged work days', { size: 14, color: MUTED }),
    ] }),
    new Paragraph({ spacing: { after: 60 }, children: [
      new TextRun({ text: '█'.repeat(filled), font: 'Courier New', size: 16, color: ORANGE }),
      new TextRun({ text: '░'.repeat(rest), font: 'Courier New', size: 16, color: MUTED }),
      new TextRun({ text: '  ' + pct + '%', font: 'Courier New', size: 16, bold: true, color: INK }),
    ] }),
    label('Work performed today'),
    new Paragraph({ spacing: { after: 60 }, children: [t(day.notes || '—', { size: 18 })] }),
  ];

  // field-report narrative: issues, change orders, successes, failures, risks, opportunities
  const seg = (lab, val) => val ? [t(lab + ': ', { size: 17, bold: true }), t(val + '   ', { size: 17 })] : [];
  const narrative = [
    ...seg('Issues identified', day.issues),
    ...seg('Potential change order', day.change_order),
    ...seg('Successes', day.successes),
    ...seg('Failures', day.failures),
    ...seg('Risks', day.risks),
    ...seg('Opportunities', day.opportunities),
  ];
  if (narrative.length) {
    children.push(label('Field report — issues, changes, risks & opportunities'));
    children.push(new Paragraph({ spacing: { after: 60 }, children: narrative }));
  }

  if (mats.length) {
    children.push(label('Materials used'));
    children.push(new Paragraph({ spacing: { after: 60 }, children: [
      t(mats.map(m => m.n + (m.q ? ' — ' + m.q : '')).join('   ·   '), { size: 16 })] }));
  }
  if (day.custom) {
    children.push(label('Site notes'));
    children.push(new Paragraph({ spacing: { after: 60 }, children: [t(day.custom, { size: 16 })] }));
  }
  children.push(new Paragraph({ spacing: { after: 100 }, children: [
    t('CREW  ', { size: 12, bold: true, color: MUTED }),
    t(crew.join('  ·  '), { size: 17, bold: true }),
  ] }));

  if (photos.length) {
    children.push(label("Today's photographs" + (photos.some(p => p.label !== 'TODAY') ? " — and how far we've come" : '')));
    const rows = [];
    for (let i = 0; i < photos.length; i += 2) {
      const cells = [photoCell(photos[i])];
      cells.push(photos[i + 1] ? photoCell(photos[i + 1])
        : new TableCell({ width: { size: 5256, type: WidthType.DXA }, children: [new Paragraph('')] }));
      rows.push(new TableRow({ children: cells }));
    }
    children.push(new Table({ width: { size: 10512, type: WidthType.DXA },
      columnWidths: [5256, 5256], borders: NB, layout: TableLayoutType.FIXED, rows }));
  }

  if (day.next_steps) {
    children.push(label('Look ahead — next steps'));
    children.push(new Paragraph({ spacing: { after: 100 }, children: [t(day.next_steps, { size: 17 })] }));
  }
  children.push(new Paragraph({
    border: { top: { style: BorderStyle.SINGLE, size: 8, color: LINE } },
    spacing: { before: 60 },
    children: [t('Generated from the Mand Restoration Photograph Database · ' +
      new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }), { size: 14, color: MUTED })],
  }));

  return new Document({ sections: [{
    properties: { page: { size: { width: 12240, height: 15840 },
      margin: { top: 720, bottom: 620, left: 864, right: 864 } } },
    children,
  }] });
}

export { Packer };

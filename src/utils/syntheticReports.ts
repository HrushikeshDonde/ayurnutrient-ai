import type { UploadedReport } from '../types';

interface SyntheticRow {
  testName: string;
  value: string;
  unit: string;
  reference: string;
  flag: string;
  method: string;
  blurred?: boolean;
}

interface SyntheticReportSpec {
  id: string;
  fileName: string;
  label: string;
  labName: string;
  labAddress: string;
  labAccreditation: string;
  reportDateText: string;
  sampleId: string;
  patientName: string;
  ageSex: string;
  referredBy: string;
  rows: SyntheticRow[];
  footerNote: string;
}

const JAN_SPEC: SyntheticReportSpec = {
  id: 'synthetic-jan-2026',
  fileName: 'Surya_Diagnostics_Jan_2026.png',
  label: 'Jan 2026 Baseline (Synthetic)',
  labName: 'SURYA DIAGNOSTICS PATHOLOGY LAB',
  labAddress: 'Plot 14, Prabhat Road, Deccan Gymkhana, Pune 411004',
  labAccreditation: 'NABL Accredited Reference Laboratory · Synthetic Demo',
  reportDateText: '14 Jan 2026',
  sampleId: 'SYD-2026-0114-882',
  patientName: 'A. Kulkarni (Synthetic Demo)',
  ageSex: '34 Y / F',
  referredBy: 'Dr. R. Deshmukh',
  rows: [
    {
      testName: 'Vitamin D (25-OH)',
      value: '16.0',
      unit: 'ng/mL',
      reference: '30.0 - 100.0',
      flag: 'LOW',
      method: 'CLIA',
    },
    {
      testName: 'HbA1c',
      value: '5.6',
      unit: '%',
      reference: '4.0 - 5.6',
      flag: 'NORMAL',
      method: 'HPLC',
    },
    {
      testName: 'Hemoglobin',
      value: '11.4',
      unit: 'g/dL',
      reference: '12.0 - 15.5',
      flag: 'LOW',
      method: 'Cyanmethemoglobin',
    },
    {
      testName: 'Fasting Blood Glucose',
      value: '94',
      unit: 'mg/dL',
      reference: '70 - 99',
      flag: 'NORMAL',
      method: 'Hexokinase',
    },
    {
      testName: 'Vitamin B12',
      value: '195',
      unit: 'pg/mL',
      reference: '200 - 900',
      flag: 'LOW',
      method: 'ECLIA',
    },
    {
      testName: 'Serum Ferritin',
      value: '38',
      unit: 'ng/mL',
      reference: '15 - 150',
      flag: 'NORMAL',
      method: 'CMIA',
    },
    {
      testName: 'Total Cholesterol',
      value: '192',
      unit: 'mg/dL',
      reference: '< 200',
      flag: 'NORMAL',
      method: 'CHOD-PAP',
    },
    {
      testName: 'Serum Calcium',
      value: '9.1',
      unit: 'mg/dL',
      reference: '8.5 - 10.5',
      flag: 'NORMAL',
      method: 'Arsenazo III',
    },
  ],
  footerNote:
    'SYNTHETIC SAMPLE REPORT FOR EDUCATIONAL DEMONSTRATION ONLY. Not a real patient record.',
};

const JUNE_SPEC: SyntheticReportSpec = {
  id: 'synthetic-june-2026',
  fileName: 'Sahyadri_Diagnostics_Jun_2026.png',
  label: 'June 2026 Follow-Up (Synthetic)',
  labName: 'SAHYADRI CLINICAL DIAGNOSTICS',
  labAddress: '28 Baner Road, Balewadi High Street, Pune 411045',
  labAccreditation: 'ISO 15189 Certified Lab · Synthetic Demo',
  reportDateText: '18 Jun 2026',
  sampleId: 'SCD-2026-0618-419',
  patientName: 'A. Kulkarni (Synthetic Demo)',
  ageSex: '34 Y / F',
  referredBy: 'Dr. R. Deshmukh',
  rows: [
    {
      testName: 'Vitamin D (25-OH)',
      value: '28.0',
      unit: 'ng/mL',
      reference: '30.0 - 100.0',
      flag: 'LOW',
      method: 'CLIA',
    },
    {
      testName: 'HbA1c',
      value: '6.1',
      unit: '%',
      reference: '4.0 - 5.6',
      flag: 'HIGH',
      method: 'HPLC',
    },
    {
      testName: 'Hemoglobin',
      value: '12.1',
      unit: 'g/dL',
      reference: '12.0 - 15.5',
      flag: 'NORMAL',
      method: 'SLS-Hb',
    },
    {
      testName: 'Fasting Blood Glucose',
      value: '108',
      unit: 'mg/dL',
      reference: '70 - 99',
      flag: 'HIGH',
      method: 'GOD-POD',
    },
    {
      testName: 'Vitamin B12',
      value: '268',
      unit: 'pg/mL',
      reference: '200 - 900',
      flag: 'NORMAL',
      method: 'ECLIA',
    },
    {
      testName: 'Serum Ferritin',
      value: 'BLUR',
      unit: 'ng/mL',
      reference: '15 - 150',
      flag: 'UNCLEAR',
      method: 'CMIA',
      blurred: true,
    },
    {
      testName: 'Total Cholesterol',
      value: '188',
      unit: 'mg/dL',
      reference: '< 200',
      flag: 'NORMAL',
      method: 'Enzymatic',
    },
    {
      testName: 'Serum Calcium',
      value: '2.30',
      unit: 'mmol/L',
      reference: '2.12 - 2.62',
      flag: 'NORMAL',
      method: 'Arsenazo III',
    },
  ],
  footerNote:
    'SYNTHETIC SAMPLE REPORT FOR EDUCATIONAL DEMONSTRATION ONLY. Ferritin cell intentionally smudged/unreadable to test uncertainty handling; Calcium reported in mmol/L to demonstrate unit-mismatch protection.',
};

function renderReportCanvas(spec: SyntheticReportSpec): string {
  const width = 1200;
  const height = 1480;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is not available in this browser.');
  }

  // Crisp paper background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  // Subtle top laboratory header band
  ctx.fillStyle = '#1B4332';
  ctx.fillRect(0, 0, width, 16);

  // Outer document frame
  ctx.strokeStyle = '#D1DFD8';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 40, width - 72, height - 80);

  // Header
  ctx.fillStyle = '#1B4332';
  ctx.font = 'bold 34px "Plus Jakarta Sans", Arial, sans-serif';
  ctx.fillText(spec.labName, 74, 114);

  ctx.fillStyle = '#4B6358';
  ctx.font = '18px Arial, sans-serif';
  ctx.fillText(spec.labAddress, 74, 146);
  ctx.fillText(spec.labAccreditation, 74, 174);

  // Stamp badge top right
  ctx.strokeStyle = '#2D6A4F';
  ctx.lineWidth = 2;
  ctx.strokeRect(width - 280, 76, 206, 62);
  ctx.fillStyle = '#2D6A4F';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SYNTHETIC DEMO', width - 177, 102);
  ctx.font = '14px monospace';
  ctx.fillText('FINAL REPORT', width - 177, 124);
  ctx.textAlign = 'left';

  // Divider
  ctx.strokeStyle = '#CBD9D1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(74, 206);
  ctx.lineTo(width - 74, 206);
  ctx.stroke();

  // Patient metadata box
  ctx.fillStyle = '#F4F9F6';
  ctx.fillRect(74, 232, width - 148, 128);
  ctx.strokeStyle = '#DCE8E1';
  ctx.strokeRect(74, 232, width - 148, 128);

  const drawMeta = (label: string, val: string, x: number, y: number) => {
    ctx.fillStyle = '#5B7468';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(label, x, y);
    ctx.fillStyle = '#172A22';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(val, x, y + 28);
  };

  drawMeta('PATIENT NAME', spec.patientName, 102, 270);
  drawMeta('AGE / SEX', spec.ageSex, 102, 326);
  drawMeta('REPORT DATE', spec.reportDateText, 580, 270);
  drawMeta('SAMPLE ID', spec.sampleId, 580, 326);
  drawMeta('REFERRED BY', spec.referredBy, 890, 270);

  // Panel title
  ctx.fillStyle = '#1B4332';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('COMPREHENSIVE METABOLIC & MICRONUTRIENT PANEL', 74, 422);

  // Table header
  const tableTop = 454;
  ctx.fillStyle = '#E8F2EC';
  ctx.fillRect(74, tableTop, width - 148, 56);
  ctx.strokeStyle = '#BDD1C7';
  ctx.strokeRect(74, tableTop, width - 148, 56);

  ctx.fillStyle = '#1B4332';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.fillText('TEST NAME', 96, tableTop + 34);
  ctx.fillText('RESULT', 472, tableTop + 34);
  ctx.fillText('UNIT', 628, tableTop + 34);
  ctx.fillText('BIOLOGICAL REF. RANGE', 762, tableTop + 34);
  ctx.fillText('FLAG', 1008, tableTop + 34);

  // Rows
  const rowHeight = 84;
  spec.rows.forEach((row, idx) => {
    const y = tableTop + 56 + idx * rowHeight;

    ctx.fillStyle = idx % 2 === 1 ? '#FAFCFB' : '#FFFFFF';
    ctx.fillRect(74, y, width - 148, rowHeight);

    ctx.strokeStyle = '#E2ECE7';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(74, y + rowHeight);
    ctx.lineTo(width - 74, y + rowHeight);
    ctx.stroke();

    // Test name + method
    ctx.fillStyle = '#172A22';
    ctx.font = 'bold 21px Arial, sans-serif';
    ctx.fillText(row.testName, 96, y + 38);
    ctx.fillStyle = '#6A8176';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillText(`Method: ${row.method}`, 96, y + 62);

    if (row.blurred) {
      // Visually simulate an unreadable printer smudge / camera glare over the result cell
      ctx.save();
      ctx.fillStyle = '#E6E9E7';
      ctx.fillRect(458, y + 14, 152, 54);

      ctx.filter = 'blur(9px)';
      ctx.fillStyle = '#5B6661';
      ctx.font = 'bold 28px monospace';
      ctx.fillText('XX.X', 476, y + 50);
      ctx.restore();

      // Glare washout strokes so zero digits are legible
      const grad = ctx.createLinearGradient(452, y + 10, 616, y + 70);
      grad.addColorStop(0, 'rgba(225, 228, 226, 0.72)');
      grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.92)');
      grad.addColorStop(1, 'rgba(210, 216, 213, 0.75)');
      ctx.fillStyle = grad;
      ctx.fillRect(458, y + 14, 152, 54);

      // Subtle dashed outline to signify scan degradation
      ctx.strokeStyle = '#B89B72';
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeRect(458, y + 14, 152, 54);
      ctx.setLineDash([]);

      // Also blur the flag text
      ctx.save();
      ctx.filter = 'blur(5px)';
      ctx.fillStyle = '#8A6D3B';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.fillText('-----', 1008, y + 48);
      ctx.restore();
    } else {
      ctx.fillStyle = row.flag === 'HIGH' ? '#9B2C2C' : row.flag === 'LOW' ? '#92400E' : '#172A22';
      ctx.font = 'bold 26px "Courier New", monospace';
      ctx.fillText(row.value, 472, y + 49);

      ctx.fillStyle =
        row.flag === 'HIGH'
          ? '#B91C1C'
          : row.flag === 'LOW'
            ? '#B45309'
            : '#2D6A4F';
      ctx.font = 'bold 17px Arial, sans-serif';
      ctx.fillText(row.flag, 1008, y + 49);
    }

    ctx.fillStyle = '#334B40';
    ctx.font = '19px "Courier New", monospace';
    ctx.fillText(row.unit, 628, y + 48);

    ctx.fillStyle = '#4B6358';
    ctx.font = '18px "Courier New", monospace';
    ctx.fillText(row.reference, 762, y + 48);
  });

  // Footer verification block
  const footerTop = 1236;
  ctx.strokeStyle = '#CBD9D1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(74, footerTop);
  ctx.lineTo(width - 74, footerTop);
  ctx.stroke();

  ctx.fillStyle = '#1B4332';
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillText('Authorized Signatory (Pathology)', 74, footerTop + 44);
  ctx.fillStyle = '#4B6358';
  ctx.font = '16px Arial, sans-serif';
  ctx.fillText('Dr. M. Joshi, MD (Pathology) · Electronically Released', 74, footerTop + 72);

  // Subtle disclaimer note
  ctx.fillStyle = '#6A8176';
  ctx.font = '15px Arial, sans-serif';
  const words = spec.footerNote.split(' ');
  let line = '';
  let lineY = footerTop + 126;
  for (const w of words) {
    const testLine = line + w + ' ';
    if (ctx.measureText(testLine).width > width - 160 && line) {
      ctx.fillText(line.trim(), 74, lineY);
      line = w + ' ';
      lineY += 24;
    } else {
      line = testLine;
    }
  }
  if (line.trim()) {
    ctx.fillText(line.trim(), 74, lineY);
  }

  return canvas.toDataURL('image/png');
}

export function generateSyntheticDemoReports(): UploadedReport[] {
  return [JAN_SPEC, JUNE_SPEC].map((spec) => {
    const dataUrl = renderReportCanvas(spec);
    const base64Data = dataUrl.split(',')[1] || '';
    const sizeBytes = Math.round((base64Data.length * 3) / 4);
    return {
      id: spec.id,
      fileName: spec.fileName,
      mimeType: 'image/png',
      base64Data,
      previewUrl: dataUrl,
      sizeBytes,
      isSynthetic: true,
      label: spec.label,
    };
  });
}

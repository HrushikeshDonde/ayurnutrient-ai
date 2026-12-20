import type {
  AlignedPoint,
  ExtractedReport,
  MeasurementStatus,
  TimelineRow,
  TrendDirection,
} from '../types';

const TEST_ALIAS_MAP: Array<{ pattern: RegExp; canonicalKey: string; displayName: string }> = [
  {
    pattern: /vitamin\s*d|25[\s-]*oh|cholecalciferol/i,
    canonicalKey: 'vitamin_d',
    displayName: 'Vitamin D (25-OH)',
  },
  {
    pattern: /hba1c|glycated\s*h|glycosylated\s*h/i,
    canonicalKey: 'hba1c',
    displayName: 'HbA1c',
  },
  {
    pattern: /^hb$|^hgb$|hemoglobin|haemoglobin/i,
    canonicalKey: 'hemoglobin',
    displayName: 'Hemoglobin',
  },
  {
    pattern: /ferritin/i,
    canonicalKey: 'ferritin',
    displayName: 'Serum Ferritin',
  },
  {
    pattern: /fasting.*glucose|glucose.*fasting|\bfbs\b|\bfpg\b/i,
    canonicalKey: 'fasting_glucose',
    displayName: 'Fasting Blood Glucose',
  },
  {
    pattern: /vitamin\s*b[\s-]*12|cobalamin/i,
    canonicalKey: 'vitamin_b12',
    displayName: 'Vitamin B12',
  },
  {
    pattern: /total\s*cholesterol|^cholesterol$/i,
    canonicalKey: 'total_cholesterol',
    displayName: 'Total Cholesterol',
  },
  {
    pattern: /calcium/i,
    canonicalKey: 'calcium',
    displayName: 'Serum Calcium',
  },
  {
    pattern: /\btsh\b|thyroid\s*stimulating/i,
    canonicalKey: 'tsh',
    displayName: 'TSH',
  },
  {
    pattern: /creatinine/i,
    canonicalKey: 'creatinine',
    displayName: 'Serum Creatinine',
  },
  {
    pattern: /\bldl\b/i,
    canonicalKey: 'ldl',
    displayName: 'LDL Cholesterol',
  },
  {
    pattern: /\bhdl\b/i,
    canonicalKey: 'hdl',
    displayName: 'HDL Cholesterol',
  },
  {
    pattern: /triglyceride/i,
    canonicalKey: 'triglycerides',
    displayName: 'Triglycerides',
  },
];

export function canonicalizeTestName(rawName: string): {
  canonicalKey: string;
  displayName: string;
} {
  const cleaned = rawName.trim();
  for (const rule of TEST_ALIAS_MAP) {
    if (rule.pattern.test(cleaned)) {
      return { canonicalKey: rule.canonicalKey, displayName: rule.displayName };
    }
  }
  return {
    canonicalKey: cleaned.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
    displayName: cleaned,
  };
}

export function normalizeUnit(unit: string): string {
  return unit
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/µ/g, 'u')
    .replace(/μ/g, 'u')
    .replace(/per/g, '/');
}

export function parseNumericValue(raw: string, isUncertain: boolean): number | null {
  if (isUncertain) return null;
  const cleaned = raw.trim().replace(/,/g, '');
  if (!cleaned || /unreadable|unclear|blur|obscured|n\/a|unknown/i.test(cleaned)) {
    return null;
  }
  const match = cleaned.match(/^[<>≤≥]?\s*(-?\d+(?:\.\d+)?)$/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) ? num : null;
}

export function parseReferenceBounds(refRange: string): {
  refLow: number | null;
  refHigh: number | null;
} {
  const cleaned = refRange.trim().replace(/,/g, '');
  if (!cleaned) return { refLow: null, refHigh: null };

  const between = cleaned.match(/(-?\d+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(-?\d+(?:\.\d+)?)/i);
  if (between) {
    return { refLow: Number(between[1]), refHigh: Number(between[2]) };
  }
  const lessThan = cleaned.match(/(?:<|≤|below|under)\s*(-?\d+(?:\.\d+)?)/i);
  if (lessThan) {
    return { refLow: 0, refHigh: Number(lessThan[1]) };
  }
  const greaterThan = cleaned.match(/(?:>|≥|above|over)\s*(-?\d+(?:\.\d+)?)/i);
  if (greaterThan) {
    return { refLow: Number(greaterThan[1]), refHigh: null };
  }
  return { refLow: null, refHigh: null };
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr || dateStr === 'Unknown') return 'Unknown Date';
  const iso = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const dt = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
  }
  const parsed = Date.parse(dateStr);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  return dateStr;
}

function sortableTimestamp(dateStr: string, fallbackIndex: number): number {
  const parsed = Date.parse(dateStr);
  if (!Number.isNaN(parsed)) return parsed;
  return fallbackIndex * 86_400_000;
}

export function sortReportsChronologically(reports: ExtractedReport[]): ExtractedReport[] {
  return [...reports]
    .map((report, index) => ({ report, sortKey: sortableTimestamp(report.report_date, index) }))
    .sort((a, b) => a.sortKey - b.sortKey)
    .map((entry) => entry.report);
}

export function alignReportsToTimeline(reports: ExtractedReport[]): {
  sortedReports: ExtractedReport[];
  rows: TimelineRow[];
} {
  const sortedReports = sortReportsChronologically(reports);
  const grouped = new Map<string, { displayName: string; points: AlignedPoint[] }>();

  for (const report of sortedReports) {
    for (const m of report.measurements) {
      const { canonicalKey, displayName } = canonicalizeTestName(m.test_name);
      const { refLow, refHigh } = parseReferenceBounds(m.reference_range);
      const isUncertain = Boolean(m.is_uncertain) || m.status === 'Uncertain';
      const numericValue = parseNumericValue(m.value, isUncertain);
      const effectiveUncertain = isUncertain || numericValue === null;

      const point: AlignedPoint = {
        reportId: report.report_id,
        reportDate: report.report_date,
        labName: report.lab_name,
        fileName: report.file_name,
        valueRaw: m.value,
        numericValue,
        unit: m.unit.trim(),
        referenceRange: m.reference_range.trim(),
        refLow,
        refHigh,
        status: effectiveUncertain ? 'Uncertain' : (m.status as MeasurementStatus),
        isUncertain: effectiveUncertain,
        uncertaintyReason:
          m.uncertainty_reason ||
          (effectiveUncertain ? 'Value could not be verified from the source document.' : undefined),
      };

      const existing = grouped.get(canonicalKey);
      if (existing) {
        existing.points.push(point);
      } else {
        grouped.set(canonicalKey, { displayName, points: [point] });
      }
    }
  }

  const rows: TimelineRow[] = [];

  for (const [canonicalKey, { displayName, points }] of grouped.entries()) {
    const earliest = points.length > 0 ? points[0] : null;
    const recent = points.length > 1 ? points[points.length - 1] : points.length === 1 ? points[0] : null;

    const nonEmptyUnits = points
      .map((p) => p.unit)
      .filter((u) => u.length > 0);
    const uniqueRawUnits = Array.from(new Set(nonEmptyUnits));
    const uniqueNormalizedUnits = Array.from(new Set(nonEmptyUnits.map(normalizeUnit)));

    const unitMismatch = uniqueNormalizedUnits.length > 1;
    const hasUncertain = points.some((p) => p.isUncertain);

    let deltaValue: number | null = null;
    let deltaPercent: number | null = null;
    let trend: TrendDirection = 'single';

    if (unitMismatch) {
      trend = 'unit_mismatch';
    } else if (hasUncertain) {
      trend = 'uncertain';
    } else if (
      points.length >= 2 &&
      earliest?.numericValue !== null &&
      recent?.numericValue !== null &&
      earliest &&
      recent
    ) {
      const diff = recent.numericValue - earliest.numericValue;
      deltaValue = Number(diff.toFixed(2));
      if (earliest.numericValue !== 0) {
        deltaPercent = Number(((diff / earliest.numericValue) * 100).toFixed(1));
      }
      if (Math.abs(diff) < 0.001) {
        trend = 'stable';
      } else if (diff > 0) {
        trend = 'up';
      } else {
        trend = 'down';
      }
    } else {
      trend = 'single';
    }

    const latestStatus: MeasurementStatus = recent?.status ?? 'Uncertain';

    rows.push({
      canonicalKey,
      displayName,
      points,
      earliest,
      recent,
      unitMismatch,
      hasUncertain,
      unitsFound: uniqueRawUnits,
      comparableUnit: unitMismatch ? '' : (uniqueRawUnits[0] ?? ''),
      deltaValue,
      deltaPercent,
      trend,
      latestStatus,
    });
  }

  // Put flagged items (High/Low/Uncertain/Unit mismatch) in an intuitive clinical order
  const priority = (row: TimelineRow): number => {
    if (row.canonicalKey === 'vitamin_d') return 1;
    if (row.canonicalKey === 'hba1c') return 2;
    if (row.canonicalKey === 'hemoglobin') return 3;
    if (row.canonicalKey === 'ferritin') return 4;
    if (row.unitMismatch) return 5;
    if (row.hasUncertain) return 6;
    if (row.latestStatus === 'High' || row.latestStatus === 'Low') return 7;
    return 8;
  };

  rows.sort((a, b) => priority(a) - priority(b) || a.displayName.localeCompare(b.displayName));

  return { sortedReports, rows };
}

export function formatDelta(delta: number | null, unit: string): string {
  if (delta === null) return '—';
  const sign = delta > 0 ? '+' : '';
  const rounded = Number.isInteger(delta) ? String(delta) : delta.toFixed(1);
  return `${sign}${rounded}${unit ? ` ${unit}` : ''}`;
}

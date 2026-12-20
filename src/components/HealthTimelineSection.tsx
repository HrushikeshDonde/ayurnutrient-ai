import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceArea,
  BarChart,
  Bar,
  Cell,
  ReferenceLine,
} from 'recharts';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  Scale,
} from 'lucide-react';
import type { ExtractedReport, MeasurementStatus, TimelineRow } from '../types';
import { formatDelta, formatShortDate } from '../utils/timeline';

interface HealthTimelineSectionProps {
  reports: ExtractedReport[];
  rows: TimelineRow[];
  isLoading: boolean;
}

function StatusDisplay({
  status,
  isUncertain,
  unitMismatch,
  reason,
}: {
  status: MeasurementStatus;
  isUncertain: boolean;
  unitMismatch?: boolean;
  reason?: string;
}) {
  if (unitMismatch) {
    return (
      <span
        title="Units differ between reports; numeric comparison skipped to avoid errors."
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/40 whitespace-nowrap"
      >
        <Scale className="w-3.5 h-3.5 shrink-0" />
        Unit Mismatch
      </span>
    );
  }
  if (isUncertain || status === 'Uncertain') {
    return (
      <span
        title={reason || 'Unreadable or ambiguous value; verify on original report.'}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold bg-[#FEF3C7] text-[#92400E] border border-[#F59E0B]/50 whitespace-nowrap"
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
        Uncertain — Verify Manually
      </span>
    );
  }
  if (status === 'High') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#991B1B] whitespace-nowrap">
        ▲ High
      </span>
    );
  }
  if (status === 'Low') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#9A3412] whitespace-nowrap">
        ▼ Low
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#2D6A4F] whitespace-nowrap">
      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
      Normal
    </span>
  );
}

export default function HealthTimelineSection({
  reports,
  rows,
  isLoading,
}: HealthTimelineSectionProps) {
  const comparableRows = useMemo(
    () =>
      rows.filter(
        (r) =>
          !r.unitMismatch &&
          !r.hasUncertain &&
          r.points.some((p) => p.numericValue !== null)
      ),
    [rows]
  );

  const [selectedKey, setSelectedKey] = useState<string>('');
  const [chartMode, setChartMode] = useState<'single' | 'overview'>('single');
  const [filterMode, setFilterMode] = useState<'all' | 'attention'>('all');

  const activeRow =
    comparableRows.find((r) => r.canonicalKey === selectedKey) ??
    comparableRows[0] ??
    null;

  const filteredRows = useMemo(() => {
    if (filterMode === 'attention') {
      return rows.filter(
        (r) =>
          r.hasUncertain ||
          r.unitMismatch ||
          r.latestStatus === 'Low' ||
          r.latestStatus === 'High'
      );
    }
    return rows;
  }, [rows, filterMode]);

  const uncertainCount = rows.filter((r) => r.hasUncertain).length;
  const mismatchCount = rows.filter((r) => r.unitMismatch).length;
  const attentionCount = rows.filter(
    (r) =>
      r.hasUncertain ||
      r.unitMismatch ||
      r.latestStatus === 'Low' ||
      r.latestStatus === 'High'
  ).length;

  const singleChartData = useMemo(() => {
    if (!activeRow) return [];
    return activeRow.points
      .filter((p) => p.numericValue !== null)
      .map((p) => ({
        dateLabel: formatShortDate(p.reportDate),
        fullDate: p.reportDate,
        labName: p.labName,
        value: p.numericValue as number,
        unit: p.unit,
        status: p.status,
        referenceRange: p.referenceRange,
      }));
  }, [activeRow]);

  const activeBounds = useMemo(() => {
    if (!activeRow) return { refLow: null as number | null, refHigh: null as number | null, domain: ['auto', 'auto'] as [number | 'auto', number | 'auto'] };
    const latestWithBounds = [...activeRow.points].reverse().find((p) => p.refLow !== null || p.refHigh !== null);
    const refLow = latestWithBounds?.refLow ?? null;
    const refHigh = latestWithBounds?.refHigh ?? null;

    const vals = singleChartData.map((d) => d.value);
    if (refLow !== null) vals.push(refLow);
    if (refHigh !== null && vals.length > 0 && refHigh < Math.max(...vals) * 2.6) {
      vals.push(refHigh);
    }
    if (vals.length === 0) return { refLow, refHigh, domain: ['auto', 'auto'] as [number | 'auto', number | 'auto'] };
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const pad = Math.max((maxVal - minVal) * 0.22, maxVal * 0.08, 0.5);
    return {
      refLow,
      refHigh,
      domain: [Number(Math.max(0, minVal - pad).toFixed(2)), Number((maxVal + pad).toFixed(2))] as [number, number],
    };
  }, [activeRow, singleChartData]);

  const overviewChartData = useMemo(() => {
    return comparableRows
      .filter((r) => r.deltaPercent !== null)
      .map((r) => ({
        name: r.displayName,
        deltaPercent: r.deltaPercent as number,
        deltaLabel: formatDelta(r.deltaValue, r.comparableUnit),
        latestStatus: r.latestStatus,
      }));
  }, [comparableRows]);

  const earliestHeaderDate = reports[0]?.report_date
    ? formatShortDate(reports[0].report_date)
    : 'Earlier';
  const recentHeaderDate =
    reports.length > 1
      ? formatShortDate(reports[reports.length - 1].report_date)
      : 'Recent';

  if (isLoading && rows.length === 0) {
    return (
      <section id="timeline" className="scroll-mt-24">
        <div className="mb-5">
          <p className="text-xs font-medium text-[#2D6A4F] tracking-wide mb-1.5">
            02. Longitudinal Timeline &amp; Trends
          </p>
          <h2 className="text-2xl font-semibold text-[#1B4332] tracking-tight">
            Extracting and aligning biomarkers…
          </h2>
        </div>
        <div className="bg-white border border-[#D5E4DC] rounded-xl p-6 space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-11 rounded bg-[#EDF4F0] animate-pulse" />
          ))}
        </div>
      </section>
    );
  }

  if (rows.length === 0) {
    return null;
  }

  return (
    <section id="timeline" className="scroll-mt-24 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#2D6A4F] tracking-wide mb-1.5">
            02. Health Timeline &amp; Trend Comparison
          </p>
          <h2 className="text-2xl font-semibold text-[#1B4332] tracking-tight">
            Aligned biomarker history across {reports.length} report{reports.length > 1 ? 's' : ''}
          </h2>
          <p className="text-sm text-[#4B6358] mt-1">
            {earliestHeaderDate} → {recentHeaderDate}
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">{rows.length} biomarkers extracted</span>
            {uncertainCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-[#92400E] font-medium tabular-nums">
                  {uncertainCount} uncertain (manual check)
                </span>
              </>
            )}
            {mismatchCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="text-[#92400E] font-medium tabular-nums">
                  {mismatchCount} unit mismatch flagged
                </span>
              </>
            )}
          </p>
        </div>

        {/* Interactive segmented filter */}
        <div className="inline-flex items-center p-1 bg-[#E7F0EB] rounded-lg border border-[#D5E4DC] self-start md:self-auto">
          <button
            type="button"
            onClick={() => setFilterMode('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === 'all'
                ? 'bg-white text-[#1B4332] shadow-xs'
                : 'text-[#4B6358] hover:text-[#1B4332]'
            }`}
          >
            All Markers ({rows.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterMode('attention')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              filterMode === 'attention'
                ? 'bg-white text-[#1B4332] shadow-xs'
                : 'text-[#4B6358] hover:text-[#1B4332]'
            }`}
          >
            Needs Attention ({attentionCount})
          </button>
        </div>
      </div>

      {/* Extracted Report Source Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {reports.map((rep, idx) => (
          <div
            key={rep.report_id}
            className="bg-white border border-[#D5E4DC] rounded-xl px-4 py-3.5"
          >
            <p className="text-[11px] font-medium text-[#597166]">
              Report {idx + 1} · {formatShortDate(rep.report_date)}
            </p>
            <p className="text-sm font-semibold text-[#1B4332] mt-0.5 truncate">
              {rep.lab_name}
            </p>
            <p className="text-xs text-[#597166] mt-0.5 truncate">
              {rep.file_name}
              <span aria-hidden="true"> · </span>
              <span className="font-mono tabular-nums">
                {rep.measurements.length} tests
              </span>
            </p>
          </div>
        ))}
      </div>

      {/* Clean Health Timeline Table */}
      <div className="bg-white border border-[#D5E4DC] rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F4F9F6] border-b border-[#D5E4DC] text-xs font-semibold text-[#334B40]">
                <th className="py-3 px-4">Test Name</th>
                <th className="py-3 px-4">
                  Earlier Report
                  <span className="block font-normal text-[11px] text-[#597166]">
                    {earliestHeaderDate}
                  </span>
                </th>
                <th className="py-3 px-4">
                  Recent Report
                  <span className="block font-normal text-[11px] text-[#597166]">
                    {recentHeaderDate}
                  </span>
                </th>
                <th className="py-3 px-4">Change / Trend</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E6EFEA] text-sm">
              {filteredRows.map((row) => {
                const isSelected = activeRow?.canonicalKey === row.canonicalKey && chartMode === 'single';
                const canChart = !row.unitMismatch && !row.hasUncertain && row.points.some((p) => p.numericValue !== null);
                const hasTwoPoints = row.points.length >= 2;
                const recentPoint = hasTwoPoints ? row.recent : null;

                return (
                  <tr
                    key={row.canonicalKey}
                    onClick={() => {
                      if (canChart) {
                        setSelectedKey(row.canonicalKey);
                        setChartMode('single');
                      }
                    }}
                    className={`transition-colors ${
                      canChart ? 'cursor-pointer hover:bg-[#F6FBF8]' : ''
                    } ${isSelected ? 'bg-[#F0F7F3]' : ''} ${
                      row.hasUncertain ? 'bg-[#FFFDF5]' : ''
                    }`}
                  >
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-semibold text-[#172A22]">
                        {row.displayName}
                      </div>
                      {row.recent?.referenceRange && (
                        <div className="text-[11px] text-[#597166] font-mono tabular-nums mt-0.5">
                          Ref: {row.recent.referenceRange}
                          {row.recent.unit ? ` ${row.recent.unit}` : ''}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {row.earliest ? (
                        <div>
                          <div className="font-mono tabular-nums font-medium text-[#172A22]">
                            {row.earliest.isUncertain ? (
                              <span className="text-[#92400E] italic font-sans text-xs">
                                Unreadable
                              </span>
                            ) : (
                              <>
                                {row.earliest.valueRaw}{' '}
                                <span className="text-xs text-[#597166] font-normal">
                                  {row.earliest.unit}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-[11px] text-[#597166] mt-0.5">
                            {formatShortDate(row.earliest.reportDate)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-[#6B8277]">—</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {recentPoint ? (
                        <div>
                          <div className="font-mono tabular-nums font-semibold text-[#172A22]">
                            {recentPoint.isUncertain ? (
                              <span className="text-[#92400E] italic font-sans text-xs">
                                Unreadable / Blurred
                              </span>
                            ) : (
                              <>
                                {recentPoint.valueRaw}{' '}
                                <span className="text-xs text-[#597166] font-normal">
                                  {recentPoint.unit}
                                </span>
                              </>
                            )}
                          </div>
                          <div className="text-[11px] text-[#597166] mt-0.5">
                            {formatShortDate(recentPoint.reportDate)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-[#6B8277]">
                          Single report only
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      {row.unitMismatch ? (
                        <div className="text-xs text-[#92400E] font-medium">
                          Not compared
                          <span className="block text-[11px] font-mono text-[#785324] mt-0.5">
                            {row.unitsFound.join(' vs ')}
                          </span>
                        </div>
                      ) : row.hasUncertain ? (
                        <div className="text-xs text-[#92400E]">
                          Skipped — unreadable value
                          {row.points.find((p) => p.isUncertain)?.uncertaintyReason && (
                            <span className="block text-[11px] text-[#785324] mt-0.5 max-w-[200px]">
                              {row.points.find((p) => p.isUncertain)?.uncertaintyReason}
                            </span>
                          )}
                        </div>
                      ) : row.trend === 'up' ? (
                        <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-xs font-semibold text-[#1B4332]">
                          <ArrowUpRight className="w-4 h-4 text-[#2D6A4F] shrink-0" />
                          <div>
                            <span>{formatDelta(row.deltaValue, row.comparableUnit)}</span>
                            {row.deltaPercent !== null && (
                              <span className="block text-[11px] font-normal text-[#597166]">
                                +{row.deltaPercent}%
                              </span>
                            )}
                          </div>
                        </div>
                      ) : row.trend === 'down' ? (
                        <div className="inline-flex items-center gap-1.5 font-mono tabular-nums text-xs font-semibold text-[#92400E]">
                          <ArrowDownRight className="w-4 h-4 text-[#B45309] shrink-0" />
                          <div>
                            <span>{formatDelta(row.deltaValue, row.comparableUnit)}</span>
                            {row.deltaPercent !== null && (
                              <span className="block text-[11px] font-normal text-[#597166]">
                                {row.deltaPercent}%
                              </span>
                            )}
                          </div>
                        </div>
                      ) : row.trend === 'stable' ? (
                        <div className="inline-flex items-center gap-1.5 text-xs text-[#4B6358]">
                          <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          No change
                        </div>
                      ) : (
                        <span className="text-xs text-[#6B8277]">Baseline</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 align-top">
                      <StatusDisplay
                        status={row.latestStatus}
                        isUncertain={row.hasUncertain}
                        unitMismatch={row.unitMismatch}
                        reason={row.points.find((p) => p.isUncertain)?.uncertaintyReason}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Recharts Trend Visualization */}
      {comparableRows.length > 0 && (
        <div className="bg-white border border-[#D5E4DC] rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5">
            <div>
              <h3 className="text-base font-semibold text-[#1B4332]">
                {chartMode === 'single' && activeRow
                  ? `${activeRow.displayName} trend`
                  : 'Percentage change across aligned biomarkers'}
              </h3>
              <p className="text-xs text-[#597166] mt-0.5">
                {chartMode === 'single' && activeRow
                  ? `Exact unit (${activeRow.comparableUnit || 'unitless'})${activeRow.recent?.referenceRange ? ` · Reference range: ${activeRow.recent.referenceRange} ${activeRow.comparableUnit}` : ''}`
                  : 'Only unit-matched, verified measurements are included in comparison charts.'}
              </p>
            </div>

            <div className="inline-flex items-center p-1 bg-[#E7F0EB] rounded-lg border border-[#D5E4DC] self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setChartMode('single')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartMode === 'single'
                    ? 'bg-white text-[#1B4332] shadow-xs'
                    : 'text-[#4B6358] hover:text-[#1B4332]'
                }`}
              >
                Single Biomarker
              </button>
              <button
                type="button"
                onClick={() => setChartMode('overview')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  chartMode === 'overview'
                    ? 'bg-white text-[#1B4332] shadow-xs'
                    : 'text-[#4B6358] hover:text-[#1B4332]'
                }`}
              >
                % Change Overview
              </button>
            </div>
          </div>

          {chartMode === 'single' && (
            <>
              <div className="flex flex-wrap gap-2 mb-5">
                {comparableRows.map((r) => {
                  const active = activeRow?.canonicalKey === r.canonicalKey;
                  return (
                    <button
                      key={r.canonicalKey}
                      type="button"
                      onClick={() => setSelectedKey(r.canonicalKey)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                          : 'bg-[#F8FCFA] text-[#334B40] border-[#D5E4DC] hover:border-[#2D6A4F]'
                      }`}
                    >
                      {r.displayName}
                    </button>
                  );
                })}
              </div>

              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={singleChartData}
                    margin={{ top: 16, right: 28, left: 4, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2ECE7" />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fontSize: 12, fill: '#4B6358' }}
                      axisLine={{ stroke: '#D5E4DC' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={activeBounds.domain}
                      tick={{ fontSize: 12, fill: '#4B6358', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: '#D5E4DC' }}
                      tickLine={false}
                      width={52}
                    />
                    {activeBounds.refLow !== null && activeBounds.refHigh !== null && (
                      <ReferenceArea
                        y1={activeBounds.refLow}
                        y2={Math.min(activeBounds.refHigh, typeof activeBounds.domain[1] === 'number' ? activeBounds.domain[1] : activeBounds.refHigh)}
                        fill="#2D6A4F"
                        fillOpacity={0.09}
                        strokeOpacity={0}
                      />
                    )}
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const item = payload[0].payload as (typeof singleChartData)[number];
                        return (
                          <div className="bg-white border border-[#C6DBD0] rounded-lg px-3.5 py-2.5 shadow-md text-xs">
                            <p className="font-semibold text-[#1B4332]">
                              {item.dateLabel}
                            </p>
                            <p className="text-[#597166] mb-1.5">{item.labName}</p>
                            <p className="font-mono tabular-nums text-sm font-bold text-[#172A22]">
                              {item.value} {item.unit}
                            </p>
                            <p className="text-[#4B6358] mt-1">
                              Status: <span className="font-semibold">{item.status}</span>
                              {item.referenceRange ? ` · Ref ${item.referenceRange}` : ''}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="value"
                      stroke="#1B4332"
                      strokeWidth={2.5}
                      dot={{ r: 6, fill: '#2D6A4F', stroke: '#FFFFFF', strokeWidth: 2 }}
                      activeDot={{ r: 7, fill: '#1B4332', stroke: '#FFFFFF', strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {activeBounds.refLow !== null && activeBounds.refHigh !== null && (
                <p className="text-[11px] text-[#597166] mt-2">
                  Shaded mint band indicates the printed laboratory reference range ({activeBounds.refLow}–{activeBounds.refHigh} {activeRow?.comparableUnit}).
                </p>
              )}
            </>
          )}

          {chartMode === 'overview' && (
            <div className="h-[290px] w-full">
              {overviewChartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-[#597166]">
                  Upload at least 2 reports with matching units to view percentage changes.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={overviewChartData}
                    layout="vertical"
                    margin={{ top: 8, right: 32, left: 24, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2ECE7" horizontal={false} />
                    <XAxis
                      type="number"
                      tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}%`}
                      tick={{ fontSize: 12, fill: '#4B6358', fontFamily: 'JetBrains Mono, monospace' }}
                      axisLine={{ stroke: '#D5E4DC' }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={150}
                      tick={{ fontSize: 12, fill: '#172A22' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine x={0} stroke="#8FA99C" />
                    <Tooltip
                      content={({ active, payload }) => {
                        if (!active || !payload?.length) return null;
                        const d = payload[0].payload as (typeof overviewChartData)[number];
                        return (
                          <div className="bg-white border border-[#C6DBD0] rounded-lg px-3.5 py-2.5 shadow-md text-xs">
                            <p className="font-semibold text-[#1B4332]">{d.name}</p>
                            <p className="font-mono tabular-nums text-sm font-bold text-[#172A22] mt-1">
                              {d.deltaPercent > 0 ? '+' : ''}{d.deltaPercent}% ({d.deltaLabel})
                            </p>
                            <p className="text-[#4B6358] mt-0.5">
                              Latest status: {d.latestStatus}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Bar dataKey="deltaPercent" radius={[0, 4, 4, 0]} maxBarSize={28}>
                      {overviewChartData.map((entry) => (
                        <Cell
                          key={entry.name}
                          fill={entry.deltaPercent >= 0 ? '#2D6A4F' : '#B45309'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

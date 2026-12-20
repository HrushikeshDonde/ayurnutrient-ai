import React, { useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Trash2,
  Eye,
  X,
  FlaskConical,
  Loader2,
  ArrowRight,
  RotateCcw,
  Image as ImageIcon,
} from 'lucide-react';
import type {
  DietaryPreference,
  Dosha,
  NutritionGoal,
  PatientProfile,
  PreferredLanguage,
  UploadedReport,
} from '../types';

import type { PersistedReportMeta } from '../utils/storage';

interface ReportUploadPanelProps {
  reports: UploadedReport[];
  savedReportsMeta?: PersistedReportMeta[];
  hasAnalysis: boolean;
  profile: PatientProfile;
  isAnalyzing: boolean;
  analyzeStage: string;
  onAddFiles: (files: FileList | File[]) => void;
  onRemoveReport: (id: string) => void;
  onLoadDemo: () => void;
  onClearReports: () => void;
  onProfileChange: (next: PatientProfile) => void;
  onAnalyze: () => void;
}

const DIET_OPTIONS: DietaryPreference[] = [
  'Vegetarian',
  'Vegan',
  'Eggetarian',
  'Non-Vegetarian',
];

const GOAL_OPTIONS: NutritionGoal[] = [
  'Balanced Nutrition',
  'Weight Management',
  'Energy Improvement',
];

const DOSHA_OPTIONS: Dosha[] = ['None', 'Vata', 'Pitta', 'Kapha'];
const LANGUAGE_OPTIONS: PreferredLanguage[] = ['English', 'Hindi', 'Marathi'];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function ReportUploadPanel({
  reports,
  savedReportsMeta = [],
  hasAnalysis,
  profile,
  isAnalyzing,
  analyzeStage,
  onAddFiles,
  onRemoveReport,
  onLoadDemo,
  onClearReports,
  onProfileChange,
  onAnalyze,
}: ReportUploadPanelProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [previewReport, setPreviewReport] = useState<UploadedReport | null>(null);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      onAddFiles(e.dataTransfer.files);
    }
  };

  return (
    <section id="upload" className="scroll-mt-24">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-xs font-medium text-[#2D6A4F] tracking-wide mb-1.5">
            01. Patient Context &amp; Lab Reports
          </p>
          <h2 className="text-2xl font-semibold text-[#1B4332] tracking-tight">
            Upload reports and set nutrition context
          </h2>
          <p className="text-sm text-[#4B6358] mt-1 max-w-2xl">
            Add two or more pathology reports (PDF, PNG, or JPG) to align biomarkers across dates, or load our synthetic Jan &amp; June demo set to test multimodal extraction immediately.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onLoadDemo}
            disabled={isAnalyzing}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#1B4332] bg-[#EAF3EE] hover:bg-[#DCECE3] border border-[#BFD5C9] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <FlaskConical className="w-4 h-4 text-[#2D6A4F]" />
            Load Synthetic Demo Reports (Jan &amp; June)
          </button>
          {(reports.length > 0 || hasAnalysis) && (
            <button
              type="button"
              onClick={onClearReports}
              disabled={isAnalyzing}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-[#4B6358] hover:text-[#991B1B] bg-white hover:bg-[#FEF2F2] border border-[#CFE0D7] hover:border-[#F5C2C2] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-4 h-4" />
              Clear All Reports
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Upload Zone & Loaded Files */}
        <div className="lg:col-span-7 bg-white border border-[#D5E4DC] rounded-xl p-6 flex flex-col">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            aria-label="Upload lab report files"
            className={`rounded-lg border border-dashed transition-colors px-6 py-8 text-center cursor-pointer ${
              isDragging
                ? 'border-[#2D6A4F] bg-[#EAF3EE]'
                : 'border-[#BDD2C7] bg-[#F8FCFA] hover:bg-[#F1F8F4] hover:border-[#2D6A4F]'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              multiple
              accept="application/pdf,image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  onAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <div className="mx-auto w-11 h-11 rounded-lg bg-[#EAF3EE] border border-[#D5E4DC] flex items-center justify-center mb-3">
              <Upload className="w-5 h-5 text-[#2D6A4F]" />
            </div>
            <p className="text-sm font-semibold text-[#1B4332]">
              Drop lab reports here, or click to browse
            </p>
            <p className="text-xs text-[#4B6358] mt-1">
              Supports PDF, PNG, JPG, and WEBP · Up to 6 reports (7 MB each)
            </p>
          </div>

          <div className="mt-5 flex-1 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-medium text-[#4B6358]">
                Queued reports ({reports.length})
              </span>
              {reports.length > 0 && (
                <button
                  type="button"
                  onClick={onClearReports}
                  disabled={isAnalyzing}
                  className="text-xs font-medium text-[#4B6358] hover:text-[#9B2C2C] transition-colors cursor-pointer disabled:opacity-50"
                >
                  Clear all
                </button>
              )}
            </div>

            {reports.length === 0 && savedReportsMeta.length > 0 ? (
              <div className="space-y-2.5">
                <p className="text-xs font-medium text-[#2D6A4F]">
                  Restored from local storage — timeline &amp; insights are ready below without re-uploading.
                </p>
                <ul className="divide-y divide-[#E6EFEA] border-t border-b border-[#E6EFEA]">
                  {savedReportsMeta.map((meta) => (
                    <li
                      key={`${meta.id}-${meta.fileName}`}
                      className="flex items-center gap-3 py-3 text-sm"
                    >
                      <div className="w-10 h-10 rounded-md border border-[#D5E4DC] bg-[#EAF3EE] flex items-center justify-center shrink-0">
                        <FileText className="w-4.5 h-4.5 text-[#2D6A4F]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#172A22] truncate">
                          {meta.labName || meta.fileName}
                        </p>
                        <p className="text-xs text-[#597166] truncate">
                          {meta.fileName}
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">
                            {meta.reportDate}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">
                            {meta.measurementCount} markers
                          </span>
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : reports.length === 0 ? (
              <div className="flex-1 min-h-[116px] rounded-lg bg-[#F8FCFA] border border-[#E6EFEA] flex flex-col items-center justify-center px-4 py-6 text-center">
                <p className="text-sm text-[#4B6358]">
                  No reports added yet.
                </p>
                <p className="text-xs text-[#647D72] mt-1">
                  Upload at least 2 reports from different dates to compare trends, or click the demo button above.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#E6EFEA] border-t border-b border-[#E6EFEA]">
                {reports.map((rep) => {
                  const isPdf = rep.mimeType === 'application/pdf';
                  return (
                    <li
                      key={rep.id}
                      className="flex items-center gap-3 py-3 text-sm"
                    >
                      <div className="w-10 h-10 rounded-md border border-[#D5E4DC] bg-[#F4F9F6] flex items-center justify-center overflow-hidden shrink-0">
                        {isPdf ? (
                          <FileText className="w-5 h-5 text-[#2D6A4F]" />
                        ) : rep.previewUrl ? (
                          <img
                            src={rep.previewUrl}
                            alt={`Thumbnail preview of ${rep.fileName}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <ImageIcon className="w-5 h-5 text-[#2D6A4F]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#172A22] truncate">
                          {rep.label || rep.fileName}
                        </p>
                        <p className="text-xs text-[#597166] truncate">
                          {rep.fileName}
                          <span aria-hidden="true"> · </span>
                          <span className="font-mono tabular-nums">
                            {formatBytes(rep.sizeBytes)}
                          </span>
                          {rep.isSynthetic && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="text-[#2D6A4F] font-medium">
                                Synthetic Sample
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewReport(rep)}
                          className="p-2 rounded-md text-[#4B6358] hover:text-[#1B4332] hover:bg-[#EAF3EE] transition-colors cursor-pointer"
                          title="Preview report"
                          aria-label={`Preview ${rep.fileName}`}
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveReport(rep.id)}
                          disabled={isAnalyzing}
                          className="p-2 rounded-md text-[#4B6358] hover:text-[#9B2C2C] hover:bg-[#FDF2F2] transition-colors cursor-pointer disabled:opacity-40"
                          title="Remove report"
                          aria-label={`Remove ${rep.fileName}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {reports.some((r) => r.isSynthetic) && (
              <p className="text-xs text-[#5A7267] mt-3">
                Demo note: June’s <span className="font-medium text-[#172A22]">Serum Ferritin</span> value is intentionally blurred/smudged to test uncertainty handling, and <span className="font-medium text-[#172A22]">Serum Calcium</span> switches units (mg/dL → mmol/L) to verify unit-mismatch protection.
              </p>
            )}
          </div>
        </div>

        {/* Right: Patient Profile Inputs + Primary CTA */}
        <div className="lg:col-span-5 bg-white border border-[#D5E4DC] rounded-xl p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-semibold text-[#1B4332]">
                Patient profile
              </h3>
              <p className="text-xs text-[#597166] mt-0.5">
                Tailors food guidance and output language without altering extracted lab values.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-[#334B40] mb-1.5">
                  Dietary preference
                </span>
                <select
                  value={profile.dietaryPreference}
                  onChange={(e) =>
                    onProfileChange({
                      ...profile,
                      dietaryPreference: e.target.value as DietaryPreference,
                    })
                  }
                  className="w-full h-10 px-3 text-sm text-[#172A22] bg-[#F8FCFA] border border-[#CFE0D7] rounded-lg focus:bg-white focus:border-[#2D6A4F] transition-colors"
                >
                  {DIET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-[#334B40] mb-1.5">
                  Nutrition goal
                </span>
                <select
                  value={profile.nutritionGoal}
                  onChange={(e) =>
                    onProfileChange({
                      ...profile,
                      nutritionGoal: e.target.value as NutritionGoal,
                    })
                  }
                  className="w-full h-10 px-3 text-sm text-[#172A22] bg-[#F8FCFA] border border-[#CFE0D7] rounded-lg focus:bg-white focus:border-[#2D6A4F] transition-colors"
                >
                  {GOAL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-[#334B40] mb-1.5">
                  Ayurvedic constitution (optional)
                </span>
                <select
                  value={profile.dosha}
                  onChange={(e) =>
                    onProfileChange({
                      ...profile,
                      dosha: e.target.value as Dosha,
                    })
                  }
                  className="w-full h-10 px-3 text-sm text-[#172A22] bg-[#F8FCFA] border border-[#CFE0D7] rounded-lg focus:bg-white focus:border-[#2D6A4F] transition-colors"
                >
                  {DOSHA_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === 'None' ? 'None selected' : `${opt} Dosha`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-[#334B40] mb-1.5">
                  Preferred language
                </span>
                <select
                  value={profile.language}
                  onChange={(e) =>
                    onProfileChange({
                      ...profile,
                      language: e.target.value as PreferredLanguage,
                    })
                  }
                  className="w-full h-10 px-3 text-sm text-[#172A22] bg-[#F8FCFA] border border-[#CFE0D7] rounded-lg focus:bg-white focus:border-[#2D6A4F] transition-colors"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === 'Hindi'
                        ? 'Hindi (हिन्दी)'
                        : opt === 'Marathi'
                          ? 'Marathi (मराठी)'
                          : 'English'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E6EFEA]">
            <button
              type="button"
              onClick={onAnalyze}
              disabled={reports.length === 0 || isAnalyzing}
              className="w-full h-11 px-5 rounded-lg bg-[#1B4332] hover:bg-[#143326] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer disabled:bg-[#9FB5AA] disabled:cursor-not-allowed"
            >
              {isAnalyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{analyzeStage || 'Analyzing health history…'}</span>
                </>
              ) : (
                <>
                  <span>Analyze Health History</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
            <p className="text-[11px] text-[#597166] mt-2 text-center">
              Runs live multimodal extraction and structured insights via Gemini on the server.
            </p>
          </div>
        </div>
      </div>

      {/* Report Preview Modal */}
      {previewReport && (
        <div
          className="fixed inset-0 z-50 bg-[#0F231A]/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPreviewReport(null)}
        >
          <div
            className="bg-white border border-[#D5E4DC] rounded-xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E6EFEA]">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1B4332] truncate">
                  {previewReport.label || previewReport.fileName}
                </p>
                <p className="text-xs text-[#597166] truncate">
                  {previewReport.fileName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewReport(null)}
                className="p-2 rounded-lg text-[#4B6358] hover:bg-[#EAF3EE] hover:text-[#1B4332] cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#F4F9F6] p-4 flex items-center justify-center">
              {previewReport.mimeType === 'application/pdf' ? (
                <div className="text-center py-12 px-6 bg-white rounded-lg border border-[#D5E4DC] max-w-md">
                  <FileText className="w-10 h-10 text-[#2D6A4F] mx-auto mb-3" />
                  <p className="text-sm font-semibold text-[#1B4332]">
                    PDF document ready for extraction
                  </p>
                  <p className="text-xs text-[#597166] mt-1">
                    {previewReport.fileName} ({formatBytes(previewReport.sizeBytes)}) will be sent directly to Gemini for multimodal reading.
                  </p>
                </div>
              ) : (
                <img
                  src={previewReport.previewUrl}
                  alt={`Full preview of ${previewReport.fileName}`}
                  referrerPolicy="no-referrer"
                  className="max-w-full h-auto rounded-md border border-[#D5E4DC] bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

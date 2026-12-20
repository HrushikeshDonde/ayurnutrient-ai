import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  FileWarning,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { exportClinicalBriefPdf } from '../utils/exportBriefPdf';
import type {
  ClinicalBrief,
  PatientProfile,
  SafetyTriageResult,
} from '../types';

interface DietitianCopilotViewProps {
  hasTimeline: boolean;
  brief: ClinicalBrief | null;
  isLoading: boolean;
  triage: SafetyTriageResult | null;
  profile: PatientProfile;
  dietitianNotes: string;
  onNotesChange: (value: string) => void;
  onGenerateBrief: () => void;
  onSwitchToPatient: () => void;
  onLoadDemoAndReturn: () => void;
}

function renderBoldLeadBullet(raw: string) {
  const clean = raw.replace(/^[-•*]\s*/, '').trim();
  const match = clean.match(/^([^:：]{2,46})[:：]\s*(.+)$/);
  if (!match) return clean;
  return (
    <>
      <strong className="font-semibold text-[#172A22]">{match[1]}:</strong>{' '}
      {match[2]}
    </>
  );
}

function buildPlainTextBrief(
  brief: ClinicalBrief,
  triage: SafetyTriageResult | null,
  notes: string
): string {
  const lines: string[] = [
    'AyurNutrient AI — 1-Minute Pre-Consult Nutrition Brief',
    'AI-Assisted Draft — Clinician Verification Required',
    `Report Window: ${brief.report_window || 'N/A'}`,
  ];

  if (triage) {
    lines.push(
      `Triage Priority (${triage.model}): ${triage.clinicianPriority.label} (${Math.round(triage.clinicianPriority.confidence * 100)}% confidence)`,
      `Data Reliability: ${triage.dataReliability.manualVerificationNeeded ? 'Manual verification recommended' : 'Extracted values verified'} (P(verify)=${Math.round(triage.dataReliability.verificationProbability * 100)}%)`
    );
  }

  lines.push('', `Summary: ${brief.headline}`, '', 'PRIORITY BIOMARKER DELTAS:');
  if (brief.priority_deltas.length === 0) {
    lines.push('- No abnormal or major delta markers flagged.');
  } else {
    brief.priority_deltas.forEach((d) => {
      lines.push(`- ${d.test}: ${d.previous} -> ${d.latest} (${d.delta}) [${d.flag}]`);
    });
  }

  lines.push('', 'DATA GAPS & UNCERTAIN VALUES:');
  if (brief.data_gaps.length === 0) {
    lines.push('- None flagged.');
  } else {
    brief.data_gaps.forEach((g) => {
      lines.push(`- ${g.item}: ${g.issue} Action: ${g.action}`);
    });
  }

  lines.push('', 'SUBJECTIVE & CONTEXT SNAPSHOT:');
  brief.subjective_snapshot.forEach((b) => lines.push(`- ${b}`));

  lines.push('', 'DRAFT NUTRITION DISCUSSION POINTS (NON-DIAGNOSTIC):');
  brief.nutrition_discussion_points.forEach((b) => lines.push(`- ${b}`));

  lines.push('', 'SUGGESTED FOLLOW-UP & MONITORING:');
  brief.follow_up_monitoring.forEach((b) => lines.push(`- ${b}`));

  lines.push('', 'DIETITIAN NOTES:');
  lines.push(notes.trim() || '(No clinician remarks entered yet.)');

  lines.push(
    '',
    'Disclaimer: Educational & nutrition support summary only. Verify all lab values directly against original pathology reports.'
  );

  return lines.join('\n');
}

function FlagCell({ flag }: { flag: ClinicalBrief['priority_deltas'][number]['flag'] }) {
  if (flag === 'High') {
    return (
      <span className="text-xs font-semibold text-[#991B1B] whitespace-nowrap">
        ▲ High
      </span>
    );
  }
  if (flag === 'Low') {
    return (
      <span className="text-xs font-semibold text-[#9A3412] whitespace-nowrap">
        ▼ Low
      </span>
    );
  }
  if (flag === 'Uncertain') {
    return (
      <span className="text-xs font-semibold text-[#92400E] whitespace-nowrap">
        Uncertain
      </span>
    );
  }
  if (flag === 'Normal') {
    return (
      <span className="text-xs font-semibold text-[#2D6A4F] whitespace-nowrap">
        Normal
      </span>
    );
  }
  return (
    <span className="text-xs font-medium text-[#334B40] whitespace-nowrap">
      Changed
    </span>
  );
}

export default function DietitianCopilotView({
  hasTimeline,
  brief,
  isLoading,
  triage,
  profile,
  dietitianNotes,
  onNotesChange,
  onGenerateBrief,
  onSwitchToPatient,
  onLoadDemoAndReturn,
}: DietitianCopilotViewProps) {
  const [copiedToast, setCopiedToast] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const handleCopy = async () => {
    if (!brief) return;
    const text = buildPlainTextBrief(brief, triage, dietitianNotes);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedToast(true);
    showToast('Copied!');
    window.setTimeout(() => setCopiedToast(false), 2200);
  };

  const handleDownloadPdf = () => {
    if (!brief) return;
    exportClinicalBriefPdf(brief, triage, profile, dietitianNotes);
    showToast('PDF Downloaded!');
  };

  if (!hasTimeline) {
    return (
      <section className="bg-white border border-[#D5E4DC] rounded-xl p-10 text-center max-w-2xl mx-auto">
        <div className="w-12 h-12 rounded-xl bg-[#EAF3EE] border border-[#CFE0D7] flex items-center justify-center mx-auto mb-4">
          <Stethoscope className="w-6 h-6 text-[#2D6A4F]" />
        </div>
        <h2 className="text-xl font-semibold text-[#1B4332]">
          No analyzed lab timeline yet
        </h2>
        <p className="text-sm text-[#4B6358] mt-2 leading-relaxed">
          Upload and analyze two or more lab reports in Patient View first, and Dietitian Copilot will generate a 1-minute pre-consult SOAP brief using the same verified timeline.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={onSwitchToPatient}
            className="px-4 py-2.5 text-sm font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors cursor-pointer"
          >
            Go to Patient View
          </button>
          <button
            type="button"
            onClick={onLoadDemoAndReturn}
            className="px-4 py-2.5 text-sm font-semibold text-[#1B4332] bg-[#EAF3EE] hover:bg-[#DCECE3] border border-[#BFD5C9] rounded-lg transition-colors cursor-pointer"
          >
            Load Synthetic Demo Reports
          </button>
        </div>
      </section>
    );
  }

  const triageIsPrompt =
    triage?.clinicianPriority.key === 'prompt_doctor_review_recommended';

  return (
    <section className="space-y-5">
      {/* Clinician Action Bar (hidden on print) */}
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#2D6A4F] tracking-wide mb-1">
            Dietitian Copilot · Pre-Consult Mode
          </p>
          <h2 className="text-2xl font-semibold text-[#1B4332] tracking-tight">
            1-Minute Pre-Consult Brief
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onGenerateBrief}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#1B4332] bg-white hover:bg-[#EAF3EE] border border-[#CFE0D7] rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2D6A4F]" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5 text-[#2D6A4F]" />
            )}
            {brief ? 'Regenerate Brief' : 'Generate Clinical Brief'}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={!brief || isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#1B4332] bg-[#EAF3EE] hover:bg-[#DCECE3] border border-[#BFD5C9] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {copiedToast ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#2D6A4F]" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Copy Brief
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!brief || isLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download PDF Brief
          </button>
        </div>
      </div>

      {/* Loading State */}
      {isLoading && !brief && (
        <div className="bg-white border border-[#D5E4DC] rounded-xl p-8 flex items-center justify-center gap-3 text-sm text-[#1B4332]">
          <Loader2 className="w-4 h-4 animate-spin text-[#2D6A4F]" />
          <span>
            Drafting structured SOAP consultation brief with{' '}
            <span className="font-mono font-medium">gemini-4-carbon</span>…
          </span>
        </div>
      )}

      {/* Printable 1-Page Clinical Brief Sheet */}
      {brief && (
        <article className="print-brief-sheet bg-white border border-[#D5E4DC] rounded-xl p-6 sm:p-7 space-y-5">
          {/* Brief Header + Strict Draft Label */}
          <div className="print-avoid-break flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#D5E4DC]">
            <div>
              <p className="text-[11px] font-semibold text-[#92400E] tracking-wide mb-1">
                AI-Assisted Draft — Clinician Verification Required
              </p>
              <h3 className="text-xl font-bold text-[#1B4332] tracking-tight">
                AyurNutrient AI · Nutrition Pre-Consult Brief
              </h3>
              <p className="text-xs text-[#4B6358] mt-1">
                Report window: <span className="font-mono tabular-nums">{brief.report_window}</span>
                <span aria-hidden="true"> · </span>
                {profile.dietaryPreference}
                <span aria-hidden="true"> · </span>
                {profile.nutritionGoal}
                {profile.dosha !== 'None' && (
                  <>
                    <span aria-hidden="true"> · </span>
                    {profile.dosha} Dosha
                  </>
                )}
              </p>
            </div>

            {triage && (
              <div
                className={`shrink-0 rounded-lg border px-3.5 py-2.5 text-left sm:text-right ${
                  triageIsPrompt
                    ? 'print-amber-box bg-[#FFF9ED] border-[#E6C98F] text-[#78350F]'
                    : 'bg-[#F0F7F3] border-[#BDD8C9] text-[#1B4332]'
                }`}
              >
                <div className="flex items-center sm:justify-end gap-1.5 text-[10px] font-semibold opacity-85">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>{triage.model} Triage</span>
                </div>
                <p className="text-xs font-bold mt-0.5">
                  {triage.clinicianPriority.label}
                </p>
                <p className="text-[11px] font-mono tabular-nums opacity-85 mt-0.5">
                  {Math.round(triage.clinicianPriority.confidence * 100)}% conf ·{' '}
                  {triage.dataReliability.manualVerificationNeeded
                    ? 'Verify source PDF'
                    : 'Data verified'}
                </p>
              </div>
            )}
          </div>

          {/* 1-line clinical focus */}
          <p className="text-sm font-medium text-[#172A22] leading-snug">
            {brief.headline}
          </p>

          {/* 1. Priority Biomarker Deltas Table */}
          <div className="print-avoid-break">
            <div className="flex items-center gap-2 mb-2.5">
              <ClipboardList className="w-4 h-4 text-[#2D6A4F] shrink-0" />
              <h4 className="text-sm font-semibold text-[#1B4332]">
                Priority Biomarker Deltas
              </h4>
            </div>
            {brief.priority_deltas.length === 0 ? (
              <p className="text-xs text-[#4B6358] py-2">
                No abnormal or major delta markers identified in unit-matched reports.
              </p>
            ) : (
              <div className="overflow-x-auto border border-[#D5E4DC] rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="print-table-header bg-[#F4F9F6] border-b border-[#D5E4DC] font-semibold text-[#1B4332]">
                      <th className="py-2 px-3">Test</th>
                      <th className="py-2 px-3">Previous</th>
                      <th className="py-2 px-3">Latest</th>
                      <th className="py-2 px-3">Delta</th>
                      <th className="py-2 px-3">Flag</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6EFEA]">
                    {brief.priority_deltas.map((row, idx) => (
                      <tr key={`${row.test}-${idx}`}>
                        <td className="py-2 px-3 font-semibold text-[#172A22]">
                          {row.test}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-[#334B40]">
                          {row.previous}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums font-semibold text-[#172A22]">
                          {row.latest}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums text-[#334B40]">
                          {row.delta}
                        </td>
                        <td className="py-2 px-3">
                          <FlagCell flag={row.flag} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 2. Data Gaps & Uncertain Values */}
          <div className="print-avoid-break print-amber-box rounded-lg border border-[#E6D5B0] bg-[#FFFDF6] p-4">
            <div className="flex items-center gap-2 mb-2">
              {brief.data_gaps.length > 0 ? (
                <FileWarning className="w-4 h-4 text-[#B45309] shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-[#2D6A4F] shrink-0" />
              )}
              <h4 className="text-sm font-semibold text-[#78350F]">
                Data Gaps &amp; Uncertain Values
              </h4>
            </div>
            {brief.data_gaps.length === 0 ? (
              <p className="text-xs text-[#334B40]">
                All extracted values were clearly legible with matching units.
              </p>
            ) : (
              <ul className="space-y-1.5 text-xs text-[#5C462A]">
                {brief.data_gaps.map((gap, idx) => (
                  <li key={`${gap.item}-${idx}`} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] shrink-0 mt-0.5" />
                    <span>
                      <strong className="font-semibold text-[#78350F]">
                        {gap.item}:
                      </strong>{' '}
                      {gap.issue}{' '}
                      <span className="font-medium text-[#92400E]">
                        ({gap.action})
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 3-Column SOAP Grid: Subjective | Discussion Points | Follow-Up */}
          <div className="print-avoid-break grid grid-cols-1 md:grid-cols-3 gap-5 pt-1">
            <div>
              <h4 className="text-sm font-semibold text-[#1B4332] pb-2 mb-2.5 border-b border-[#E6EFEA]">
                Subjective &amp; Context Snapshot
              </h4>
              <ul className="space-y-2 text-xs text-[#334B40] leading-relaxed">
                {brief.subjective_snapshot.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#2D6A4F] shrink-0"
                    />
                    <span>{renderBoldLeadBullet(bullet)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-[#1B4332] pb-2 mb-2.5 border-b border-[#E6EFEA]">
                Draft Nutrition Discussion Points
              </h4>
              <ul className="space-y-2 text-xs text-[#334B40] leading-relaxed">
                {brief.nutrition_discussion_points.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#2D6A4F] shrink-0"
                    />
                    <span>{renderBoldLeadBullet(bullet)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-[#1B4332] pb-2 mb-2.5 border-b border-[#E6EFEA]">
                Suggested Follow-Up &amp; Monitoring
              </h4>
              <ul className="space-y-2 text-xs text-[#334B40] leading-relaxed">
                {brief.follow_up_monitoring.map((bullet, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span
                      aria-hidden="true"
                      className="mt-1.5 w-1.5 h-1.5 rounded-full bg-[#2D6A4F] shrink-0"
                    />
                    <span>{renderBoldLeadBullet(bullet)}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Editable Dietitian Notes */}
          <div className="print-avoid-break pt-3 border-t border-[#E6EFEA]">
            <label
              htmlFor="dietitian-notes"
              className="block text-sm font-semibold text-[#1B4332] mb-2"
            >
              Dietitian Notes
            </label>
            <textarea
              id="dietitian-notes"
              rows={4}
              value={dietitianNotes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="Type your clinical assessment, dietary targets, or follow-up remarks here before copying or printing…"
              className="no-print w-full px-3.5 py-2.5 text-sm text-[#172A22] bg-[#F8FCFA] border border-[#CFE0D7] rounded-lg focus:bg-white focus:border-[#2D6A4F] transition-colors resize-y"
            />
            <div className="print-only text-xs text-[#172A22] whitespace-pre-wrap border border-[#D5E4DC] rounded-md p-3 min-h-[54px] bg-[#FAFCFB]">
              {dietitianNotes.trim() || 'No clinician remarks recorded.'}
            </div>
          </div>

          {/* Quiet Print Attribution Footer */}
          <p className="text-[10px] text-[#597166] pt-2 border-t border-[#EDF3F0]">
            AI-Assisted Draft — Clinician Verification Required. Generated via gemini-4-carbon with gemini-decision-1 triage check. Educational &amp; nutrition support only — not for medical diagnosis or treatment.
          </p>
        </article>
      )}

      {/* Confirmation Toast */}
      {toastMessage && (
        <div
          role="status"
          className="no-print fixed bottom-6 right-6 z-50 bg-[#1B4332] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg inline-flex items-center gap-2"
        >
          <Check className="w-3.5 h-3.5 text-[#9AD1B3]" />
          {toastMessage}
        </div>
      )}
    </section>
  );
}

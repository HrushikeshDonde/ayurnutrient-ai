import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import type { SafetyTriageResult } from '../types';

interface SafetyTriageBannerProps {
  triage: SafetyTriageResult | null;
  isLoading: boolean;
}

const PRIORITY_STYLES: Record<
  SafetyTriageResult['clinicianPriority']['key'],
  {
    bg: string;
    border: string;
    text: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  routine_nutrition_check: {
    bg: 'bg-[#F0F7F3]',
    border: 'border-[#BDD8C9]',
    text: 'text-[#1B4332]',
    badgeBg: 'bg-[#2D6A4F]',
    badgeText: 'text-white',
  },
  discuss_with_dietitian_soon: {
    bg: 'bg-[#F8FAF5]',
    border: 'border-[#C9DBC4]',
    text: 'text-[#1B4332]',
    badgeBg: 'bg-[#2D6A4F]',
    badgeText: 'text-white',
  },
  prompt_doctor_review_recommended: {
    bg: 'bg-[#FFF9ED]',
    border: 'border-[#E6C98F]',
    text: 'text-[#78350F]',
    badgeBg: 'bg-[#B45309]',
    badgeText: 'text-white',
  },
};

export default function SafetyTriageBanner({
  triage,
  isLoading,
}: SafetyTriageBannerProps) {
  if (isLoading && !triage) {
    return (
      <div className="bg-white border border-[#D5E4DC] rounded-xl px-5 py-4 flex items-center gap-3 text-sm text-[#1B4332]">
        <Loader2 className="w-4 h-4 animate-spin text-[#2D6A4F] shrink-0" />
        <span>
          Running AI Safety &amp; Triage Check via <span className="font-mono font-medium">gemini-decision-1</span>…
        </span>
      </div>
    );
  }

  if (!triage) {
    return null;
  }

  const pStyle = PRIORITY_STYLES[triage.clinicianPriority.key];
  const priorityConfPct = Math.round(triage.clinicianPriority.confidence * 100);
  const verifyPct = Math.round(triage.dataReliability.verificationProbability * 100);
  const needsVerify = triage.dataReliability.manualVerificationNeeded;
  const scoreNormalized =
    triage.dataReliability.reliabilityMaxScore > 0
      ? (triage.dataReliability.reliabilityScore /
          triage.dataReliability.reliabilityMaxScore) *
        10
      : 0;

  return (
    <section
      aria-label="AI Safety and Triage Check"
      className={`rounded-xl border ${pStyle.border} ${pStyle.bg} p-5`}
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        {/* Left: Clinician Review Priority */}
        <div className="flex items-start gap-3.5 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-lg bg-white border border-[#D5E4DC] flex items-center justify-center shrink-0 mt-0.5">
            <Stethoscope className={`w-5 h-5 ${pStyle.text}`} />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#334B40] tracking-wide">
                AI Safety &amp; Triage Check
              </span>
              <span aria-hidden="true" className="text-[#8CA398] text-xs">
                ·
              </span>
              <span className="text-xs font-mono text-[#4B6358]">
                {triage.model}
              </span>
              <span aria-hidden="true" className="text-[#8CA398] text-xs">
                ·
              </span>
              <span className="text-xs font-mono tabular-nums text-[#4B6358]">
                {triage.durationMs} ms · 0 output tokens
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
              <span
                className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold ${pStyle.badgeBg} ${pStyle.badgeText}`}
              >
                {triage.clinicianPriority.label}
              </span>
              <span className="text-xs font-mono tabular-nums text-[#334B40]">
                {priorityConfPct}% confidence
              </span>
            </div>
          </div>
        </div>

        {/* Right: Data Reliability Check */}
        <div className="lg:border-l lg:border-[#D5E4DC] lg:pl-5 flex items-start gap-3 shrink-0 lg:max-w-[340px]">
          <div className="mt-0.5 shrink-0">
            {needsVerify ? (
              <AlertTriangle className="w-5 h-5 text-[#B45309]" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-[#2D6A4F]" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#172A22] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#2D6A4F] shrink-0" />
              Data Reliability Check
            </p>
            <p
              className={`text-sm font-semibold mt-0.5 ${
                needsVerify ? 'text-[#92400E]' : 'text-[#1B4332]'
              }`}
            >
              {needsVerify
                ? 'Manual verification recommended'
                : 'Extracted values verified'}
            </p>
            <p className="text-xs text-[#4B6358] font-mono tabular-nums mt-0.5">
              P(verify): {verifyPct}% · Score {scoreNormalized.toFixed(1)}/10 ({triage.dataReliability.reliabilityLabel})
            </p>
          </div>
        </div>
      </div>

      {/* Subtle calibrated probability breakdown strip */}
      {Object.keys(triage.clinicianPriority.probabilities).length > 0 && (
        <div className="mt-4 pt-3.5 border-t border-[#D5E4DC]/80 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            {
              key: 'routine_nutrition_check',
              label: 'Routine Nutrition Check',
            },
            {
              key: 'discuss_with_dietitian_soon',
              label: 'Discuss with Dietitian Soon',
            },
            {
              key: 'prompt_doctor_review_recommended',
              label: 'Prompt Doctor Review',
            },
          ].map((opt) => {
            const pct = Math.round(
              (triage.clinicianPriority.probabilities[opt.key] ?? 0) * 100
            );
            const isSelected = triage.clinicianPriority.key === opt.key;
            return (
              <div key={opt.key} className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    className={
                      isSelected
                        ? 'font-semibold text-[#172A22]'
                        : 'text-[#597166]'
                    }
                  >
                    {opt.label}
                  </span>
                  <span className="font-mono tabular-nums text-[#334B40]">
                    {pct}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/80 border border-[#D5E4DC]/70 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isSelected
                        ? opt.key === 'prompt_doctor_review_recommended'
                          ? 'bg-[#B45309]'
                          : 'bg-[#2D6A4F]'
                        : 'bg-[#9CB5A8]'
                    }`}
                    style={{ width: `${Math.max(pct, 2)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

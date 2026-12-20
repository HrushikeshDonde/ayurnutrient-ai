import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Loader2,
  RefreshCw,
  UtensilsCrossed,
} from 'lucide-react';
import { exportDietPlanPdf } from '../utils/exportDietPlanPdf';
import type {
  DietPlan,
  MealSlot,
  PatientProfile,
} from '../types';

interface DietPlanSectionProps {
  hasTimeline: boolean;
  plan: DietPlan | null;
  profile: PatientProfile;
  isGenerating: boolean;
  swappingKey: string | null;
  onGeneratePlan: () => void;
  onSwapMeal: (dayNumber: number, slot: MealSlot, currentDish: string) => void;
  onGoToTimeline?: () => void;
  onLoadDemo?: () => void;
}

export default function DietPlanSection({
  hasTimeline,
  plan,
  profile,
  isGenerating,
  swappingKey,
  onGeneratePlan,
  onSwapMeal,
  onGoToTimeline,
  onLoadDemo,
}: DietPlanSectionProps) {
  const [activeDayIndex, setActiveDayIndex] = useState(0);
  const [downloadedToast, setDownloadedToast] = useState(false);

  if (!hasTimeline) {
    return (
      <section id="diet-plan" className="scroll-mt-24 space-y-5">
        <div>
          <p className="text-xs font-medium text-[#2D6A4F] tracking-wide mb-1.5">
            Adaptive Meal Planning
          </p>
          <h2 className="text-2xl font-semibold text-[#1B4332] tracking-tight">
            7-Day Adaptive Diet Plan
          </h2>
          <p className="text-sm text-[#4B6358] mt-1">
            Practical Indian home-style meals tailored to your verified biomarker trends, dietary preference, goal, and optional dosha.
          </p>
        </div>

        <div className="bg-white border border-[#D5E4DC] rounded-xl p-8 text-center">
          <div className="w-11 h-11 rounded-lg bg-[#EAF3EE] border border-[#D5E4DC] flex items-center justify-center mx-auto mb-3">
            <UtensilsCrossed className="w-5 h-5 text-[#2D6A4F]" />
          </div>
          <p className="text-sm font-semibold text-[#1B4332]">
            Analyze lab reports to unlock your 7-day meal draft
          </p>
          <p className="text-xs text-[#597166] mt-1.5 max-w-md mx-auto leading-relaxed">
            Upload your blood test reports or load the Jan &amp; June synthetic demo set on the Upload &amp; Timeline tab first so every meal targets your real biomarker trends.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
            {onLoadDemo && (
              <button
                type="button"
                onClick={onLoadDemo}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors cursor-pointer"
              >
                Load Demo Reports
              </button>
            )}
            {onGoToTimeline && (
              <button
                type="button"
                onClick={onGoToTimeline}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#1B4332] bg-[#EAF3EE] hover:bg-[#DCECE3] border border-[#BFD5C9] rounded-lg transition-colors cursor-pointer"
              >
                Go to Upload &amp; Timeline
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  const safeDayIndex =
    plan && activeDayIndex < plan.days.length ? activeDayIndex : 0;
  const activeDay = plan?.days[safeDayIndex] ?? null;

  const handleDownloadPdf = () => {
    if (!plan) return;
    exportDietPlanPdf(plan, profile);
    setDownloadedToast(true);
    window.setTimeout(() => setDownloadedToast(false), 2400);
  };

  return (
    <section id="diet-plan" className="scroll-mt-24 space-y-5">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#2D6A4F] tracking-wide mb-1.5">
            04. Adaptive Meal Planning
          </p>
          <h2 className="text-2xl font-semibold text-[#1B4332] tracking-tight">
            7-Day Adaptive Diet Plan
          </h2>
          <p className="text-sm text-[#4B6358] mt-1">
            Practical Indian home-style meals tailored for {profile.dietaryPreference}
            <span aria-hidden="true"> · </span>
            {profile.nutritionGoal}
            {profile.dosha !== 'None' && (
              <>
                <span aria-hidden="true"> · </span>
                {profile.dosha} Dosha
              </>
            )}
            <span aria-hidden="true"> · </span>
            {profile.language}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {plan && (
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#1B4332] bg-[#EAF3EE] hover:bg-[#DCECE3] border border-[#BFD5C9] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#2D6A4F]" />
              Download 7-Day Plan (PDF)
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setActiveDayIndex(0);
              onGeneratePlan();
            }}
            disabled={isGenerating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Generating 7-Day Plan…
              </>
            ) : plan ? (
              <>
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate Plan
              </>
            ) : (
              <>
                <UtensilsCrossed className="w-3.5 h-3.5" />
                Generate 7-Day Plan
              </>
            )}
          </button>
        </div>
      </div>

      {/* Prominent Amber Safety Badge */}
      <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#FEF3C7] border border-[#F59E0B]/50 text-[#92400E] text-xs font-semibold">
        <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0" />
        <span>AI Wellness Draft — Pending Dietitian Approval</span>
      </div>

      {/* Empty On-Demand State */}
      {!plan && !isGenerating && (
        <div className="bg-white border border-[#D5E4DC] rounded-xl p-8 text-center">
          <div className="w-11 h-11 rounded-lg bg-[#EAF3EE] border border-[#D5E4DC] flex items-center justify-center mx-auto mb-3">
            <UtensilsCrossed className="w-5 h-5 text-[#2D6A4F]" />
          </div>
          <p className="text-sm font-semibold text-[#1B4332]">
            Generate a personalized 7-day Indian meal draft
          </p>
          <p className="text-xs text-[#597166] mt-1 max-w-lg mx-auto leading-relaxed">
            Built on demand with <span className="font-mono">gemini-4-carbon</span> from your verified biomarker trends, dietary preference, goal, and optional dosha — with single-meal swaps and PDF export.
          </p>
          <button
            type="button"
            onClick={onGeneratePlan}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors cursor-pointer"
          >
            <UtensilsCrossed className="w-4 h-4" />
            Generate 7-Day Plan
          </button>
        </div>
      )}

      {/* Loading State */}
      {isGenerating && !plan && (
        <div className="bg-white border border-[#D5E4DC] rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-sm text-[#1B4332]">
            <Loader2 className="w-4 h-4 animate-spin text-[#2D6A4F]" />
            <span>
              Creating 7 days of adaptive Indian home-style meals with{' '}
              <span className="font-mono font-medium">gemini-4-carbon</span>…
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-lg bg-[#EEF5F1] animate-pulse" />
            ))}
          </div>
        </div>
      )}

      {/* Tabbed Day 1 – Day 7 UI */}
      {plan && activeDay && (
        <div className="bg-white border border-[#D5E4DC] rounded-xl p-6 space-y-5">
          {plan.plan_summary && (
            <p className="text-sm text-[#334B40] leading-relaxed">
              {plan.plan_summary}
            </p>
          )}

          {/* Horizontal Pill Tabs */}
          <div
            role="tablist"
            aria-label="Select meal plan day"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {plan.days.map((day, idx) => {
              const active = idx === safeDayIndex;
              return (
                <button
                  key={day.day}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveDayIndex(idx)}
                  className={`px-4 py-2 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer border ${
                    active
                      ? 'bg-[#1B4332] text-white border-[#1B4332]'
                      : 'bg-[#F4F9F6] text-[#334B40] border-[#D5E4DC] hover:border-[#2D6A4F] hover:text-[#1B4332]'
                  }`}
                >
                  {day.label || `Day ${day.day}`}
                </button>
              );
            })}
          </div>

          {/* 4 Crisp Meal Cards for the Selected Day */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {activeDay.meals.map((meal) => {
              const cardKey = `${activeDay.day}:${meal.slot}`;
              const isSwapping = swappingKey === cardKey;
              return (
                <article
                  key={cardKey}
                  className="bg-[#FAFCFB] border border-[#DCE8E1] rounded-xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#2D6A4F] tracking-wide">
                        {meal.slot}
                      </span>
                      <button
                        type="button"
                        disabled={isSwapping || isGenerating}
                        onClick={() =>
                          onSwapMeal(activeDay.day, meal.slot, meal.dish_name)
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-[#1B4332] bg-white hover:bg-[#EAF3EE] border border-[#CFE0D7] rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        {isSwapping ? (
                          <>
                            <Loader2 className="w-3 h-3 animate-spin text-[#2D6A4F]" />
                            Swapping…
                          </>
                        ) : (
                          <>
                            <RefreshCw className="w-3 h-3 text-[#2D6A4F]" />
                            Swap Meal
                          </>
                        )}
                      </button>
                    </div>

                    <h3 className="text-base font-semibold text-[#172A22] leading-snug">
                      {meal.dish_name}
                    </h3>

                    <p className="text-sm text-[#4B6358] leading-snug">
                      {meal.prep_tip}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-[#E6EFEA]">
                    <span className="inline-flex items-center text-[11px] font-medium text-[#1B4332] bg-[#EAF3EE] px-2.5 py-1 rounded">
                      {meal.tag}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Confirmation Toast */}
      {downloadedToast && (
        <div
          role="status"
          className="fixed bottom-6 right-6 z-50 bg-[#1B4332] text-white text-xs font-semibold px-4 py-2.5 rounded-lg shadow-lg inline-flex items-center gap-2"
        >
          <Check className="w-3.5 h-3.5 text-[#9AD1B3]" />
          PDF Downloaded!
        </div>
      )}
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  FileBarChart2,
  HardDrive,
  ShieldAlert,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import ReportUploadPanel from './components/ReportUploadPanel';
import SafetyTriageBanner from './components/SafetyTriageBanner';
import HealthTimelineSection from './components/HealthTimelineSection';
import InsightsAndChatSection from './components/InsightsAndChatSection';
import ApiTraceDrawer from './components/ApiTraceDrawer';
import DietitianCopilotView from './components/DietitianCopilotView';
import DietPlanSection from './components/DietPlanSection';
import ThaliCheckSection from './components/ThaliCheckSection';
import { generateSyntheticDemoReports } from './utils/syntheticReports';
import { alignReportsToTimeline } from './utils/timeline';
import {
  DEFAULT_PROFILE,
  clearPersistedState,
  extractReportsMeta,
  loadPersistedState,
  savePersistedState,
  type PersistedReportMeta,
} from './utils/storage';
import type {
  ApiTraceEntry,
  AppRole,
  ChatMessage,
  ClinicalBrief,
  DietMeal,
  DietPlan,
  ExtractedReport,
  MealSlot,
  NutritionInsights,
  PatientProfile,
  PatientTab,
  PreferredLanguage,
  SafetyTriageResult,
  ThaliCheckResult,
  TimelineRow,
  UploadedMealImage,
  UploadedReport,
} from './types';

function readFileAsBase64(file: File): Promise<{ base64Data: string; previewUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64Data = dataUrl.split(',')[1] || '';
      resolve({ base64Data, previewUrl: dataUrl });
    };
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsDataURL(file);
  });
}

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export default function App() {
  const initialSavedRef = useRef<ReturnType<typeof loadPersistedState> | undefined>(
    undefined
  );
  if (initialSavedRef.current === undefined) {
    initialSavedRef.current = loadPersistedState();
  }
  const initialSaved = initialSavedRef.current;

  const [reports, setReports] = useState<UploadedReport[]>([]);
  const [savedReportsMeta, setSavedReportsMeta] = useState<PersistedReportMeta[]>(
    () => initialSaved?.reportsMeta ?? []
  );
  const [profile, setProfile] = useState<PatientProfile>(
    () => initialSaved?.profile ?? DEFAULT_PROFILE
  );

  const [activeRole, setActiveRole] = useState<AppRole>('patient');
  const [activePatientTab, setActivePatientTab] = useState<PatientTab>('timeline');
  const [extractedReports, setExtractedReports] = useState<ExtractedReport[]>(
    () => initialSaved?.extractedReports ?? []
  );
  const [triage, setTriage] = useState<SafetyTriageResult | null>(
    () => initialSaved?.triage ?? null
  );
  const [insights, setInsights] = useState<NutritionInsights | null>(
    () => initialSaved?.insights ?? null
  );
  const [clinicalBrief, setClinicalBrief] = useState<ClinicalBrief | null>(
    () => initialSaved?.clinicalBrief ?? null
  );
  const [dietitianNotes, setDietitianNotes] = useState(
    () => initialSaved?.dietitianNotes ?? ''
  );
  const [dietPlan, setDietPlan] = useState<DietPlan | null>(
    () => initialSaved?.dietPlan ?? null
  );
  const [mealImage, setMealImage] = useState<UploadedMealImage | null>(null);
  const [thaliResult, setThaliResult] = useState<ThaliCheckResult | null>(
    () => initialSaved?.thaliResult ?? null
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeStage, setAnalyzeStage] = useState('');
  const [isRunningTriage, setIsRunningTriage] = useState(false);
  const [isGeneratingInsights, setIsGeneratingInsights] = useState(false);
  const [isGeneratingBrief, setIsGeneratingBrief] = useState(false);
  const [isGeneratingDietPlan, setIsGeneratingDietPlan] = useState(false);
  const [swappingKey, setSwappingKey] = useState<string | null>(null);
  const [isCheckingThali, setIsCheckingThali] = useState(false);
  const [isTranslatingThali, setIsTranslatingThali] = useState(false);
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [traceEntries, setTraceEntries] = useState<ApiTraceEntry[]>(
    () => initialSaved?.traceEntries ?? []
  );
  const [isTraceOpen, setIsTraceOpen] = useState(false);
  const hasInitializedRef = useRef(false);
  const thaliTranslateSeqRef = useRef(0);

  const hasCachedHistory =
    extractedReports.length > 0 ||
    savedReportsMeta.length > 0 ||
    insights !== null ||
    dietPlan !== null ||
    clinicalBrief !== null ||
    thaliResult !== null;

  useEffect(() => {
    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      return;
    }

    const isDefaultProfile =
      profile.dietaryPreference === DEFAULT_PROFILE.dietaryPreference &&
      profile.nutritionGoal === DEFAULT_PROFILE.nutritionGoal &&
      profile.dosha === DEFAULT_PROFILE.dosha &&
      profile.language === DEFAULT_PROFILE.language;

    const isCompletelyEmpty =
      extractedReports.length === 0 &&
      savedReportsMeta.length === 0 &&
      triage === null &&
      insights === null &&
      clinicalBrief === null &&
      dietitianNotes.trim() === '' &&
      dietPlan === null &&
      thaliResult === null &&
      traceEntries.length === 0 &&
      isDefaultProfile;

    if (isCompletelyEmpty) {
      clearPersistedState();
      return;
    }

    savePersistedState({
      profile,
      reportsMeta:
        extractedReports.length > 0
          ? extractReportsMeta(extractedReports)
          : savedReportsMeta,
      extractedReports,
      triage,
      insights,
      clinicalBrief,
      dietitianNotes,
      dietPlan,
      thaliResult,
      traceEntries,
    });
  }, [
    profile,
    savedReportsMeta,
    extractedReports,
    triage,
    insights,
    clinicalBrief,
    dietitianNotes,
    dietPlan,
    thaliResult,
    traceEntries,
  ]);

  const aligned = useMemo(
    () => alignReportsToTimeline(extractedReports),
    [extractedReports]
  );

  const pushTrace = useCallback((partial: Omit<ApiTraceEntry, 'id' | 'timestamp'>) => {
    const entry: ApiTraceEntry = {
      ...partial,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: nowTimeLabel(),
    };
    setTraceEntries((prev) => [entry, ...prev]);
  }, []);

  const handleAddFiles = useCallback(async (fileList: FileList | File[]) => {
    setErrorBanner(null);
    const incoming = Array.from(fileList);
    const allowed = new Set([
      'application/pdf',
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);

    const added: UploadedReport[] = [];
    const skipped: string[] = [];

    for (const file of incoming) {
      if (!allowed.has(file.type)) {
        skipped.push(`${file.name} (unsupported format)`);
        continue;
      }
      if (file.size > 7 * 1024 * 1024) {
        skipped.push(`${file.name} (exceeds 7 MB limit)`);
        continue;
      }
      try {
        const { base64Data, previewUrl } = await readFileAsBase64(file);
        added.push({
          id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          fileName: file.name,
          mimeType: file.type as UploadedReport['mimeType'],
          base64Data,
          previewUrl: file.type.startsWith('image/') ? previewUrl : '',
          sizeBytes: file.size,
        });
      } catch {
        skipped.push(`${file.name} (read failed)`);
      }
    }

    if (added.length > 0) {
      setReports((prev) => [...prev, ...added].slice(0, 6));
    }
    if (skipped.length > 0) {
      setErrorBanner(`Skipped files: ${skipped.join(', ')}`);
    }
  }, []);

  const handleLoadDemo = useCallback(() => {
    setErrorBanner(null);
    try {
      const demoReports = generateSyntheticDemoReports();
      setReports(demoReports);
      setSavedReportsMeta([]);
      setExtractedReports([]);
      setTriage(null);
      setInsights(null);
      setClinicalBrief(null);
      setDietitianNotes('');
      setDietPlan(null);
      setThaliResult(null);
      setMessages([]);
      setActiveRole('patient');
      setActivePatientTab('timeline');
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Could not generate synthetic demo reports.'
      );
    }
  }, []);

  const handleRemoveReport = useCallback((id: string) => {
    setReports((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handleClearReports = useCallback(() => {
    clearPersistedState();
    setReports([]);
    setSavedReportsMeta([]);
    setProfile(DEFAULT_PROFILE);
    setExtractedReports([]);
    setTriage(null);
    setInsights(null);
    setClinicalBrief(null);
    setDietitianNotes('');
    setDietPlan(null);
    setSwappingKey(null);
    setMealImage(null);
    setThaliResult(null);
    setMessages([]);
    setTraceEntries([]);
    setErrorBanner(null);
    setActivePatientTab('timeline');
  }, []);

  const requestInsights = useCallback(
    async (
      timelineRows: TimelineRow[],
      sortedReports: ExtractedReport[],
      targetProfile: PatientProfile,
      targetLanguage: PreferredLanguage
    ) => {
      setIsGeneratingInsights(true);
      try {
        const response = await fetch('/api/insights', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            timeline: timelineRows,
            reports: sortedReports,
            profile: targetProfile,
            language: targetLanguage,
          }),
        });
        const data = await response.json();
        if (data?.trace) {
          pushTrace(data.trace);
        }
        if (!response.ok) {
          throw new Error(data?.error || `Insights request failed (${response.status}).`);
        }
        setInsights(data.insights as NutritionInsights);
      } catch (err) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Failed to generate nutrition insights.'
        );
      } finally {
        setIsGeneratingInsights(false);
      }
    },
    [pushTrace]
  );

  const requestTriage = useCallback(
    async (
      timelineRows: TimelineRow[],
      sortedReports: ExtractedReport[],
      targetProfile: PatientProfile
    ) => {
      setIsRunningTriage(true);
      try {
        const response = await fetch('/api/triage', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            timeline: timelineRows,
            reports: sortedReports,
            profile: targetProfile,
          }),
        });
        const data = await response.json();
        if (data?.trace) {
          pushTrace(data.trace);
        }
        if (!response.ok) {
          throw new Error(data?.error || `Safety check failed (${response.status}).`);
        }
        setTriage(data.triage as SafetyTriageResult);
      } catch (err) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Could not complete the AI Safety & Triage Check.'
        );
      } finally {
        setIsRunningTriage(false);
      }
    },
    [pushTrace]
  );

  const requestClinicalBrief = useCallback(
    async (
      timelineRows: TimelineRow[],
      sortedReports: ExtractedReport[],
      targetProfile: PatientProfile,
      targetTriage: SafetyTriageResult | null
    ) => {
      if (timelineRows.length === 0) return;
      setErrorBanner(null);
      setIsGeneratingBrief(true);
      try {
        const response = await fetch('/api/clinical-brief', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            timeline: timelineRows,
            reports: sortedReports,
            profile: targetProfile,
            triage: targetTriage,
          }),
        });
        const data = await response.json();
        if (data?.trace) {
          pushTrace(data.trace);
        }
        if (!response.ok) {
          throw new Error(
            data?.error || `Clinical brief request failed (${response.status}).`
          );
        }
        setClinicalBrief(data.brief as ClinicalBrief);
      } catch (err) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Could not generate the Dietitian Copilot brief.'
        );
      } finally {
        setIsGeneratingBrief(false);
      }
    },
    [pushTrace]
  );

  const handleRoleSwitch = useCallback(
    (nextRole: AppRole) => {
      setActiveRole(nextRole);
      setErrorBanner(null);
      if (
        nextRole === 'dietitian' &&
        aligned.rows.length > 0 &&
        !clinicalBrief &&
        !isGeneratingBrief
      ) {
        void requestClinicalBrief(
          aligned.rows,
          aligned.sortedReports,
          profile,
          triage
        );
      }
    },
    [aligned, clinicalBrief, isGeneratingBrief, profile, triage, requestClinicalBrief]
  );

  const handleGenerateDietPlan = useCallback(async () => {
    if (aligned.rows.length === 0) return;
    setErrorBanner(null);
    setIsGeneratingDietPlan(true);
    try {
      const response = await fetch('/api/diet-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          timeline: aligned.rows,
          profile,
          language: profile.language,
        }),
      });
      const data = await response.json();
      if (data?.trace) {
        pushTrace(data.trace);
      }
      if (!response.ok) {
        throw new Error(data?.error || `Diet plan request failed (${response.status}).`);
      }
      setDietPlan(data.plan as DietPlan);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Could not generate the 7-day diet plan.'
      );
    } finally {
      setIsGeneratingDietPlan(false);
    }
  }, [aligned.rows, profile, pushTrace]);

  const handleSwapMeal = useCallback(
    async (dayNumber: number, slot: MealSlot, currentDish: string) => {
      if (!dietPlan) return;
      const key = `${dayNumber}:${slot}`;
      setErrorBanner(null);
      setSwappingKey(key);

      const avoidDishes = dietPlan.days
        .filter((d) => d.day === dayNumber)
        .flatMap((d) => d.meals.map((m) => m.dish_name));

      try {
        const response = await fetch('/api/swap-meal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dayNumber,
            slot,
            currentDish,
            avoidDishes,
            timeline: aligned.rows,
            profile,
            language: dietPlan.language,
          }),
        });
        const data = await response.json();
        if (data?.trace) {
          pushTrace(data.trace);
        }
        if (!response.ok) {
          throw new Error(data?.error || `Meal swap failed (${response.status}).`);
        }
        const newMeal = data.meal as DietMeal;
        setDietPlan((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            days: prev.days.map((d) => {
              if (d.day !== dayNumber) return d;
              return {
                ...d,
                meals: d.meals.map((m) => (m.slot === slot ? newMeal : m)),
              };
            }),
          };
        });
      } catch (err) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Could not swap this meal right now.'
        );
      } finally {
        setSwappingKey(null);
      }
    },
    [dietPlan, aligned.rows, profile, pushTrace]
  );

  const handleSelectMealImage = useCallback((img: UploadedMealImage | null) => {
    setMealImage(img);
    setThaliResult(null);
    setErrorBanner(null);
  }, []);

  const handleCheckThali = useCallback(async () => {
    if (!mealImage) return;
    setErrorBanner(null);
    setIsCheckingThali(true);
    try {
      const response = await fetch('/api/check-thali', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: mealImage.base64Data,
          mimeType: mealImage.mimeType,
          fileName: mealImage.fileName,
          timeline: aligned.rows,
          profile,
          language: profile.language,
        }),
      });
      const data = await response.json();
      if (data?.trace) {
        pushTrace(data.trace);
      }
      if (!response.ok) {
        throw new Error(data?.error || `Thali check failed (${response.status}).`);
      }
      setThaliResult(data.result as ThaliCheckResult);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Could not analyze this meal photo right now.'
      );
    } finally {
      setIsCheckingThali(false);
    }
  }, [mealImage, aligned.rows, profile, pushTrace]);

  const handleAnalyze = useCallback(async () => {
    if (reports.length === 0) return;
    setErrorBanner(null);
    setActiveRole('patient');
    setActivePatientTab('timeline');
    setIsAnalyzing(true);
    setAnalyzeStage('Reading lab reports (gemini-4-carbon)…');
    setTriage(null);
    setClinicalBrief(null);
    setDietitianNotes('');
    setDietPlan(null);
    setSwappingKey(null);
    setThaliResult(null);
    setMessages([]);

    try {
      const response = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reports: reports.map((r) => ({
            id: r.id,
            fileName: r.fileName,
            mimeType: r.mimeType,
            base64Data: r.base64Data,
          })),
        }),
      });

      const data = await response.json();
      if (data?.trace) {
        pushTrace(data.trace);
      }
      if (!response.ok) {
        throw new Error(data?.error || `Extraction failed (${response.status}).`);
      }

      const extracted = (data.reports || []) as ExtractedReport[];
      setExtractedReports(extracted);
      setSavedReportsMeta(extractReportsMeta(extracted));

      const nextAligned = alignReportsToTimeline(extracted);

      // Scroll smoothly to triage & timeline while both calls complete
      window.setTimeout(() => {
        document.getElementById('timeline')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);

      setAnalyzeStage(`Running triage check & ${profile.language} insights…`);
      await Promise.all([
        requestTriage(nextAligned.rows, nextAligned.sortedReports, profile),
        requestInsights(
          nextAligned.rows,
          nextAligned.sortedReports,
          profile,
          profile.language
        ),
      ]);
    } catch (err) {
      setErrorBanner(
        err instanceof Error
          ? err.message
          : 'Could not analyze health history. Please try again.'
      );
    } finally {
      setIsAnalyzing(false);
      setAnalyzeStage('');
    }
  }, [reports, profile, pushTrace, requestInsights, requestTriage]);

  const translateThaliResult = useCallback(
    async (existingResult: ThaliCheckResult, targetLanguage: PreferredLanguage) => {
      if (existingResult.language === targetLanguage) return;
      const reqId = ++thaliTranslateSeqRef.current;
      setIsTranslatingThali(true);
      try {
        const response = await fetch('/api/translate-thali', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            result: existingResult,
            targetLanguage,
          }),
        });
        const data = await response.json();
        if (data?.trace) {
          pushTrace(data.trace);
        }
        if (!response.ok) {
          throw new Error(
            data?.error || `Thali translation failed (${response.status}).`
          );
        }
        if (reqId === thaliTranslateSeqRef.current) {
          setThaliResult(data.result as ThaliCheckResult);
        }
      } catch (err) {
        if (reqId === thaliTranslateSeqRef.current) {
          setErrorBanner(
            err instanceof Error
              ? err.message
              : 'Could not translate the meal check result.'
          );
        }
      } finally {
        if (reqId === thaliTranslateSeqRef.current) {
          setIsTranslatingThali(false);
        }
      }
    },
    [pushTrace]
  );

  const handleSwitchLanguage = useCallback(
    async (nextLang: PreferredLanguage) => {
      const nextProfile: PatientProfile = { ...profile, language: nextLang };
      setProfile(nextProfile);
      setErrorBanner(null);

      const tasks: Array<Promise<void>> = [];
      if (aligned.rows.length > 0) {
        tasks.push(
          requestInsights(
            aligned.rows,
            aligned.sortedReports,
            nextProfile,
            nextLang
          )
        );
      }
      if (thaliResult && thaliResult.language !== nextLang) {
        tasks.push(translateThaliResult(thaliResult, nextLang));
      }
      await Promise.all(tasks);
    },
    [profile, aligned, thaliResult, requestInsights, translateThaliResult]
  );

  const handleProfileChange = useCallback(
    (nextProfile: PatientProfile) => {
      const languageChanged = nextProfile.language !== profile.language;
      setProfile(nextProfile);
      if (languageChanged && thaliResult && thaliResult.language !== nextProfile.language) {
        void translateThaliResult(thaliResult, nextProfile.language);
      }
    },
    [profile.language, thaliResult, translateThaliResult]
  );

  const handleSendMessage = useCallback(
    async (text: string) => {
      setErrorBanner(null);
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
        language: profile.language,
        timestamp: nowTimeLabel(),
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setIsSendingChat(true);

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: messages.map((m) => ({ role: m.role, content: m.content })),
            timeline: aligned.rows,
            profile,
            language: profile.language,
          }),
        });
        const data = await response.json();
        if (data?.trace) {
          pushTrace(data.trace);
        }
        if (!response.ok) {
          throw new Error(data?.error || `Chat request failed (${response.status}).`);
        }
        const assistantMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: String(data.reply || ''),
          language: profile.language,
          timestamp: nowTimeLabel(),
        };
        setMessages((prev) => [...prev, assistantMsg]);
      } catch (err) {
        setErrorBanner(
          err instanceof Error
            ? err.message
            : 'Could not get a follow-up answer right now.'
        );
      } finally {
        setIsSendingChat(false);
      }
    },
    [messages, aligned.rows, profile, pushTrace]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F9F6] text-[#172A22]">
      {/* Persistent Top Disclaimer Banner */}
      <div className="no-print bg-[#1B4332] text-[#EAF3EE] text-xs px-4 py-2">
        <div className="max-w-[1200px] mx-auto flex items-center justify-center gap-2 text-center">
          <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-[#9AD1B3]" />
          <p className="leading-snug">
            Educational &amp; Nutrition Support Only — Not for Medical Diagnosis or Treatment. Always consult a qualified doctor or dietitian.
          </p>
        </div>
      </div>

      {/* Clean 3-Zone Header with Segmented Role Toggle */}
      <header className="no-print sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#D5E4DC]">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4 sm:gap-6">
          <button
            type="button"
            onClick={() => handleRoleSwitch('patient')}
            className="text-lg font-bold tracking-tight text-[#1B4332] whitespace-nowrap shrink-0 cursor-pointer"
          >
            AyurNutrient AI
          </button>

          {/* Segmented Role Toggle */}
          <div
            role="tablist"
            aria-label="Workspace mode"
            className="inline-flex items-center p-1 bg-[#E7F0EB] border border-[#CFE0D7] rounded-full shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeRole === 'patient'}
              onClick={() => handleRoleSwitch('patient')}
              className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeRole === 'patient'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-[#334B40] hover:text-[#1B4332]'
              }`}
            >
              Patient View
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeRole === 'dietitian'}
              onClick={() => handleRoleSwitch('dietitian')}
              className={`px-3 sm:px-4 py-1.5 text-xs font-semibold rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeRole === 'dietitian'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-[#334B40] hover:text-[#1B4332]'
              }`}
            >
              Dietitian Copilot
            </button>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {hasCachedHistory && (
              <span
                title="Extracted history & preferences are saved locally in this browser"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-[#1B4332] bg-[#EAF3EE] border border-[#BFD5C9] rounded-full whitespace-nowrap shrink-0"
              >
                <HardDrive className="w-3 h-3 text-[#2D6A4F] shrink-0" />
                Saved Locally
              </span>
            )}
            <div className="hidden sm:flex items-center shrink-0">
              {reports.length === 0 ? (
                <button
                  type="button"
                  onClick={handleLoadDemo}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Load Demo Set
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleAnalyze}
                  disabled={isAnalyzing}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#2D6A4F] hover:bg-[#1B4332] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
                >
                  {isAnalyzing ? 'Analyzing…' : 'Analyze Reports'}
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-10">
        {/* Inline Error Banner */}
        {errorBanner && (
          <div
            role="alert"
            className="no-print bg-[#FEF2F2] border border-[#F5C2C2] rounded-xl px-4 py-3 flex items-start justify-between gap-3 text-sm text-[#7F1D1D]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#B91C1C] mt-0.5 shrink-0" />
              <p className="leading-snug">{errorBanner}</p>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="p-1 rounded hover:bg-[#FDE2E2] cursor-pointer shrink-0"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {activeRole === 'patient' ? (
          <>
            {/* Focused Workspace Title */}
            <div className="max-w-3xl">
              <h1 className="text-3xl sm:text-4xl font-bold text-[#1B4332] tracking-tight leading-tight">
                Intelligent Health History &amp; Adaptive Nutrition Agent
              </h1>
              <p className="text-sm sm:text-base text-[#4B6358] mt-2.5 leading-relaxed">
                Compare longitudinal lab reports with strict unit-matching and uncertainty safeguards, then turn verified shifts into practical, culturally aware nutrition notes in English, Hindi, or Marathi.
              </p>
            </div>

            {/* Clean Non-Linear Patient View Tab Bar */}
            <nav
              role="tablist"
              aria-label="Patient workspace sections"
              className="flex items-center gap-1.5 border-b border-[#D5E4DC] overflow-x-auto pb-px"
            >
              {[
                {
                  id: 'timeline' as const,
                  label: 'Upload & Timeline',
                  icon: FileBarChart2,
                },
                {
                  id: 'diet-plan' as const,
                  label: '7-Day Diet Plan',
                  icon: UtensilsCrossed,
                },
                {
                  id: 'thali' as const,
                  label: 'Check My Thali',
                  icon: Camera,
                },
              ].map((tab) => {
                const Icon = tab.icon;
                const active = activePatientTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActivePatientTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer -mb-px ${
                      active
                        ? 'border-[#1B4332] text-[#1B4332]'
                        : 'border-transparent text-[#597166] hover:text-[#1B4332] hover:border-[#BFD5C9]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#2D6A4F]' : 'text-[#6B8277]'
                      }`}
                    />
                    {tab.label}
                  </button>
                );
              })}
            </nav>

            {activePatientTab === 'timeline' && (
              <div className="space-y-12">
                {/* Section 1: Upload & Patient Profile */}
                <ReportUploadPanel
                  reports={reports}
                  savedReportsMeta={savedReportsMeta}
                  hasAnalysis={hasCachedHistory}
                  profile={profile}
                  isAnalyzing={isAnalyzing}
                  analyzeStage={analyzeStage}
                  onAddFiles={handleAddFiles}
                  onRemoveReport={handleRemoveReport}
                  onLoadDemo={handleLoadDemo}
                  onClearReports={handleClearReports}
                  onProfileChange={handleProfileChange}
                  onAnalyze={handleAnalyze}
                />

                {/* AI Safety & Triage Check (Decisions API: gemini-decision-1) */}
                <SafetyTriageBanner
                  triage={triage}
                  isLoading={isRunningTriage}
                />

                {/* Section 2 & 3: Timeline Table + Interactive Trend Chart */}
                <HealthTimelineSection
                  reports={aligned.sortedReports}
                  rows={aligned.rows}
                  isLoading={isAnalyzing && aligned.rows.length === 0}
                />

                {/* Section 4: Context-Aware Insights + Multilingual Q&A */}
                <InsightsAndChatSection
                  insights={insights}
                  profile={profile}
                  timeline={aligned.rows}
                  isGeneratingInsights={isGeneratingInsights}
                  messages={messages}
                  isSendingChat={isSendingChat}
                  hasTimeline={aligned.rows.length > 0}
                  onSwitchLanguage={handleSwitchLanguage}
                  onSendMessage={handleSendMessage}
                  onPushTrace={pushTrace}
                />
              </div>
            )}

            {activePatientTab === 'diet-plan' && (
              <DietPlanSection
                hasTimeline={aligned.rows.length > 0}
                plan={dietPlan}
                profile={profile}
                isGenerating={isGeneratingDietPlan}
                swappingKey={swappingKey}
                onGeneratePlan={() => void handleGenerateDietPlan()}
                onSwapMeal={(dayNumber, slot, currentDish) =>
                  void handleSwapMeal(dayNumber, slot, currentDish)
                }
                onGoToTimeline={() => setActivePatientTab('timeline')}
                onLoadDemo={handleLoadDemo}
              />
            )}

            {activePatientTab === 'thali' && (
              <ThaliCheckSection
                hasTimeline={aligned.rows.length > 0}
                profile={profile}
                mealImage={mealImage}
                result={thaliResult}
                isChecking={isCheckingThali}
                isTranslating={isTranslatingThali}
                onSelectMealImage={handleSelectMealImage}
                onCheckThali={() => void handleCheckThali()}
                onSwitchLanguage={(lang) => void handleSwitchLanguage(lang)}
                onLocalError={(msg) => setErrorBanner(msg)}
              />
            )}
          </>
        ) : (
          <DietitianCopilotView
            hasTimeline={aligned.rows.length > 0}
            brief={clinicalBrief}
            isLoading={isGeneratingBrief}
            triage={triage}
            profile={profile}
            dietitianNotes={dietitianNotes}
            onNotesChange={setDietitianNotes}
            onGenerateBrief={() =>
              void requestClinicalBrief(
                aligned.rows,
                aligned.sortedReports,
                profile,
                triage
              )
            }
            onSwitchToPatient={() => handleRoleSwitch('patient')}
            onLoadDemoAndReturn={() => {
              handleLoadDemo();
              setActiveRole('patient');
            }}
          />
        )}

        {/* Collapsible Live Gemini API Trace Drawer (hidden on print) */}
        <ApiTraceDrawer
          entries={traceEntries}
          isOpen={isTraceOpen}
          onToggle={() => setIsTraceOpen((prev) => !prev)}
        />
      </main>

      {/* Quiet Footer */}
      <footer className="no-print border-t border-[#D5E4DC] bg-white mt-12">
        <div className="max-w-[1200px] mx-auto px-5 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#597166]">
          <span>AyurNutrient AI · Educational &amp; Nutrition Support Only</span>
          <span>Reports processed statelessly with no client-side API keys</span>
        </div>
      </footer>
    </div>
  );
}

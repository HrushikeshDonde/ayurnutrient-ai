import type {
  ApiTraceEntry,
  ClinicalBrief,
  DietPlan,
  ExtractedReport,
  NutritionInsights,
  PatientProfile,
  SafetyTriageResult,
  ThaliCheckResult,
} from '../types';

export const STORAGE_KEY = 'ayurnutrient_state_v1';
const MAX_PERSISTED_TRACE_ENTRIES = 20;

export interface PersistedReportMeta {
  id: string;
  fileName: string;
  reportDate: string;
  labName: string;
  measurementCount: number;
}

export interface PersistedAppState {
  version: 1;
  savedAt: string;
  profile: PatientProfile;
  reportsMeta: PersistedReportMeta[];
  extractedReports: ExtractedReport[];
  triage: SafetyTriageResult | null;
  insights: NutritionInsights | null;
  clinicalBrief: ClinicalBrief | null;
  dietitianNotes: string;
  dietPlan: DietPlan | null;
  thaliResult: ThaliCheckResult | null;
  traceEntries: ApiTraceEntry[];
}

export const DEFAULT_PROFILE: PatientProfile = {
  dietaryPreference: 'Vegetarian',
  nutritionGoal: 'Balanced Nutrition',
  dosha: 'None',
  language: 'English',
};

export function extractReportsMeta(
  extractedReports: ExtractedReport[]
): PersistedReportMeta[] {
  return extractedReports.map((r) => ({
    id: r.report_id,
    fileName: r.file_name,
    reportDate: r.report_date,
    labName: r.lab_name,
    measurementCount: Array.isArray(r.measurements) ? r.measurements.length : 0,
  }));
}

export function loadPersistedState(): PersistedAppState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedAppState> | null;
    if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
      return null;
    }

    const safeProfile: PatientProfile = {
      dietaryPreference:
        parsed.profile?.dietaryPreference ?? DEFAULT_PROFILE.dietaryPreference,
      nutritionGoal:
        parsed.profile?.nutritionGoal ?? DEFAULT_PROFILE.nutritionGoal,
      dosha: parsed.profile?.dosha ?? DEFAULT_PROFILE.dosha,
      language: parsed.profile?.language ?? DEFAULT_PROFILE.language,
    };

    const extractedReports = Array.isArray(parsed.extractedReports)
      ? parsed.extractedReports
      : [];

    const reportsMeta = Array.isArray(parsed.reportsMeta)
      ? parsed.reportsMeta
      : extractReportsMeta(extractedReports);

    return {
      version: 1,
      savedAt: typeof parsed.savedAt === 'string' ? parsed.savedAt : '',
      profile: safeProfile,
      reportsMeta,
      extractedReports,
      triage: parsed.triage ?? null,
      insights: parsed.insights ?? null,
      clinicalBrief: parsed.clinicalBrief ?? null,
      dietitianNotes:
        typeof parsed.dietitianNotes === 'string' ? parsed.dietitianNotes : '',
      dietPlan: parsed.dietPlan ?? null,
      thaliResult: parsed.thaliResult ?? null,
      traceEntries: Array.isArray(parsed.traceEntries)
        ? parsed.traceEntries.slice(0, MAX_PERSISTED_TRACE_ENTRIES)
        : [],
    };
  } catch {
    return null;
  }
}

export function savePersistedState(
  state: Omit<PersistedAppState, 'version' | 'savedAt'>
): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const payload: PersistedAppState = {
      version: 1,
      savedAt: new Date().toISOString(),
      profile: state.profile,
      reportsMeta: state.reportsMeta,
      extractedReports: state.extractedReports,
      triage: state.triage,
      insights: state.insights,
      clinicalBrief: state.clinicalBrief,
      dietitianNotes: state.dietitianNotes,
      dietPlan: state.dietPlan,
      thaliResult: state.thaliResult,
      traceEntries: state.traceEntries.slice(0, MAX_PERSISTED_TRACE_ENTRIES),
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    // Handle storage quota or restricted iframe contexts gracefully
    return false;
  }
}

export function clearPersistedState(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

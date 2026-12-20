export type DietaryPreference =
  | 'Vegetarian'
  | 'Vegan'
  | 'Eggetarian'
  | 'Non-Vegetarian';

export type NutritionGoal =
  | 'Balanced Nutrition'
  | 'Weight Management'
  | 'Energy Improvement';

export type Dosha = 'None' | 'Vata' | 'Pitta' | 'Kapha';

export type PreferredLanguage = 'English' | 'Hindi' | 'Marathi';

export interface PatientProfile {
  dietaryPreference: DietaryPreference;
  nutritionGoal: NutritionGoal;
  dosha: Dosha;
  language: PreferredLanguage;
}

export interface UploadedReport {
  id: string;
  fileName: string;
  mimeType: 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
  previewUrl: string;
  sizeBytes: number;
  isSynthetic?: boolean;
  label?: string;
}

export type MeasurementStatus = 'Low' | 'Normal' | 'High' | 'Uncertain';

export interface ExtractedMeasurement {
  test_name: string;
  value: string;
  unit: string;
  reference_range: string;
  status: MeasurementStatus;
  is_uncertain: boolean;
  uncertainty_reason?: string;
}

export interface ExtractedReport {
  report_id: string;
  file_name: string;
  report_date: string;
  lab_name: string;
  patient_label?: string;
  measurements: ExtractedMeasurement[];
  notes?: string;
}

export type TrendDirection =
  | 'up'
  | 'down'
  | 'stable'
  | 'uncertain'
  | 'unit_mismatch'
  | 'single';

export interface AlignedPoint {
  reportId: string;
  reportDate: string;
  labName: string;
  fileName: string;
  valueRaw: string;
  numericValue: number | null;
  unit: string;
  referenceRange: string;
  refLow: number | null;
  refHigh: number | null;
  status: MeasurementStatus;
  isUncertain: boolean;
  uncertaintyReason?: string;
}

export interface TimelineRow {
  canonicalKey: string;
  displayName: string;
  points: AlignedPoint[];
  earliest: AlignedPoint | null;
  recent: AlignedPoint | null;
  unitMismatch: boolean;
  hasUncertain: boolean;
  unitsFound: string[];
  comparableUnit: string;
  deltaValue: number | null;
  deltaPercent: number | null;
  trend: TrendDirection;
  latestStatus: MeasurementStatus;
}

export interface InsightCardSection {
  title: string;
  bullets: string[];
}

export interface NutritionInsights {
  language: PreferredLanguage;
  summary_headline: string;
  confirmed_observations: InsightCardSection;
  nutrition_considerations: InsightCardSection;
  missing_uncertain: InsightCardSection;
  dietitian_questions: InsightCardSection;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: PreferredLanguage;
  timestamp: string;
}

export interface LiveTranscriptItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

export type TriagePriorityKey =
  | 'routine_nutrition_check'
  | 'discuss_with_dietitian_soon'
  | 'prompt_doctor_review_recommended';

export interface SafetyTriageResult {
  model: string;
  clinicianPriority: {
    key: TriagePriorityKey;
    label:
      | 'Routine Nutrition Check'
      | 'Discuss with Dietitian Soon'
      | 'Prompt Doctor Review Recommended';
    confidence: number;
    probabilities: Record<string, number>;
  };
  dataReliability: {
    manualVerificationNeeded: boolean;
    verificationProbability: number;
    verificationConfidence: number;
    reliabilityScore: number;
    reliabilityMaxScore: number;
    reliabilityLabel: string;
    scoreConfidence: number;
    probabilities: Record<string, number>;
  };
  durationMs: number;
}

export type AppRole = 'patient' | 'dietitian';

export type PatientTab = 'timeline' | 'diet-plan' | 'thali';

export interface ClinicalBriefDeltaRow {
  test: string;
  previous: string;
  latest: string;
  delta: string;
  flag: 'Low' | 'Normal' | 'High' | 'Uncertain' | 'Changed';
}

export interface ClinicalBriefDataGap {
  item: string;
  issue: string;
  action: string;
}

export interface ClinicalBrief {
  headline: string;
  report_window: string;
  priority_deltas: ClinicalBriefDeltaRow[];
  data_gaps: ClinicalBriefDataGap[];
  subjective_snapshot: string[];
  nutrition_discussion_points: string[];
  follow_up_monitoring: string[];
}

export type MealSlot = 'Breakfast' | 'Lunch' | 'Evening Snack' | 'Dinner';

export interface DietMeal {
  slot: MealSlot;
  dish_name: string;
  prep_tip: string;
  tag: string;
}

export interface DietDay {
  day: number;
  label: string;
  meals: DietMeal[];
}

export interface DietPlan {
  language: PreferredLanguage;
  plan_summary: string;
  days: DietDay[];
}

export type LabFitRating =
  | 'Great Fit'
  | 'Good with Small Tweaks'
  | 'Watch Portions';

export interface UploadedMealImage {
  fileName: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64Data: string;
  previewUrl: string;
  isSample?: boolean;
}

export interface ThaliCheckResult {
  language: PreferredLanguage;
  detected_items: string[];
  lab_fit_rating: LabFitRating;
  fit_rating_label: string;
  fit_reason: string;
  rating_reason?: string;
  what_works: string[];
  watch_out_swaps: string[];
  disclaimer: string;
}

export interface ApiTraceEntry {
  id: string;
  endpoint:
    | '/api/extract'
    | '/api/insights'
    | '/api/chat'
    | '/api/triage'
    | '/api/clinical-brief'
    | '/api/diet-plan'
    | '/api/swap-meal'
    | '/api/check-thali'
    | '/api/translate-thali'
    | '/api/live-token'
    | 'live:gemini-live-1';
  label: string;
  model: string;
  status: 'success' | 'error';
  httpStatus: number;
  durationMs: number;
  timestamp: string;
  interactionId?: string;
  payloadSummary?: string;
  rawJson: unknown;
  errorMessage?: string;
}

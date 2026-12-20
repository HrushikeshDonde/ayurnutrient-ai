import { useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  Globe,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Utensils,
} from 'lucide-react';
import sampleThaliImg from '../assets/images/sample_indian_thali_1797673353614.jpg';
import type {
  LabFitRating,
  PatientProfile,
  PreferredLanguage,
  ThaliCheckResult,
  UploadedMealImage,
} from '../types';

interface ThaliCheckSectionProps {
  hasTimeline: boolean;
  profile: PatientProfile;
  mealImage: UploadedMealImage | null;
  result: ThaliCheckResult | null;
  isChecking: boolean;
  isTranslating: boolean;
  onSelectMealImage: (image: UploadedMealImage | null) => void;
  onCheckThali: () => void;
  onSwitchLanguage: (lang: PreferredLanguage) => void;
  onLocalError: (message: string) => void;
}

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const LANGUAGE_OPTIONS: Array<{ value: PreferredLanguage; label: string }> = [
  { value: 'English', label: 'English' },
  { value: 'Hindi', label: 'हिन्दी' },
  { value: 'Marathi', label: 'मराठी' },
];

const UI_LABELS: Record<
  PreferredLanguage,
  {
    detected: string;
    whatWorks: string;
    watchOut: string;
    disclaimer: string;
    translating: string;
    restoredNote: string;
  }
> = {
  English: {
    detected: 'Detected Items',
    whatWorks: 'What Works for Your Labs',
    watchOut: 'Watch Out / Smart Swap',
    disclaimer: 'Educational nutrition estimate — not medical advice.',
    translating: 'Translating…',
    restoredNote:
      'Last result restored from local storage — upload a new photo anytime to re-check.',
  },
  Hindi: {
    detected: 'पहचाने गए व्यंजन',
    whatWorks: 'आपकी रिपोर्ट के लिए बेहतर क्या है',
    watchOut: 'ध्यान दें / स्मार्ट बदलाव',
    disclaimer: 'शैक्षिक पोषण अनुमान — यह चिकित्सकीय सलाह नहीं है।',
    translating: 'अनुवाद हो रहा है…',
    restoredNote:
      'पिछला परिणाम लोकल स्टोरेज से लोड किया गया — दोबारा जांच के लिए नई फोटो अपलोड करें।',
  },
  Marathi: {
    detected: 'ओळखलेले पदार्थ',
    whatWorks: 'तुमच्या रिपोर्टसाठी काय फायदेशीर आहे',
    watchOut: 'काळजी घ्या / स्मार्ट बदल',
    disclaimer: 'शैक्षणिक पोषण अंदाज — हा वैद्यकीय सल्ला नाही.',
    translating: 'भाषांतर सुरू आहे…',
    restoredNote:
      'मागील निकाल लोकल स्टोरेजमधून लोड झाला — पुन्हा तपासण्यासाठी नवीन फोटो अपलोड करा.',
  },
};

function renderBulletWithLeadIn(bullet: string) {
  const colonIdx = bullet.indexOf(':');
  if (colonIdx > 0 && colonIdx <= 44) {
    const lead = bullet.slice(0, colonIdx + 1);
    const rest = bullet.slice(colonIdx + 1).trim();
    return (
      <>
        <strong className="font-semibold text-[#172A22]">{lead}</strong>{' '}
        <span>{rest}</span>
      </>
    );
  }
  return <span>{bullet}</span>;
}

function getRatingStyles(rating: LabFitRating): {
  container: string;
  icon: typeof CheckCircle2;
} {
  if (rating === 'Great Fit') {
    return {
      container: 'bg-[#E6F4EC] border-[#A7D7BC] text-[#14532D]',
      icon: CheckCircle2,
    };
  }
  if (rating === 'Watch Portions') {
    return {
      container: 'bg-[#FEECEC] border-[#F4B8B8] text-[#8A1C1C]',
      icon: AlertTriangle,
    };
  }
  return {
    container: 'bg-[#FEF3C7] border-[#F5C563] text-[#8A4B08]',
    icon: AlertTriangle,
  };
}

function blobToBase64(blob: Blob): Promise<{ base64Data: string; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64Data = dataUrl.split(',')[1] || '';
      resolve({ base64Data, dataUrl });
    };
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(blob);
  });
}

export default function ThaliCheckSection({
  hasTimeline,
  profile,
  mealImage,
  result,
  isChecking,
  isTranslating,
  onSelectMealImage,
  onCheckThali,
  onSwitchLanguage,
  onLocalError,
}: ThaliCheckSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingSample, setIsLoadingSample] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      onLocalError('Please upload a JPG, PNG, or WebP meal photo.');
      return;
    }
    if (file.size > 7 * 1024 * 1024) {
      onLocalError('Meal photo exceeds the 7 MB size limit.');
      return;
    }
    try {
      const { base64Data, dataUrl } = await blobToBase64(file);
      setPreviewFailed(false);
      onSelectMealImage({
        fileName: file.name,
        mimeType: file.type as UploadedMealImage['mimeType'],
        base64Data,
        previewUrl: dataUrl,
        isSample: false,
      });
    } catch {
      onLocalError(`Could not read "${file.name}". Please try another image.`);
    }
  };

  const handleLoadSampleThali = async () => {
    setIsLoadingSample(true);
    try {
      const response = await fetch(sampleThaliImg);
      if (!response.ok) {
        throw new Error('Could not load sample thali image.');
      }
      const blob = await response.blob();
      const { base64Data, dataUrl } = await blobToBase64(blob);
      const mimeType: UploadedMealImage['mimeType'] =
        blob.type === 'image/png' || blob.type === 'image/webp'
          ? blob.type
          : 'image/jpeg';

      setPreviewFailed(false);
      onSelectMealImage({
        fileName: 'Sample_Indian_Thali.jpg',
        mimeType,
        base64Data,
        previewUrl: dataUrl,
        isSample: true,
      });
    } catch {
      onLocalError('Could not load the sample thali photo. Please upload a meal photo.');
    } finally {
      setIsLoadingSample(false);
    }
  };

  const displayLang = result?.language ?? profile.language;
  const labels = UI_LABELS[displayLang] ?? UI_LABELS.English;
  const ratingMeta = result ? getRatingStyles(result.lab_fit_rating) : null;
  const RatingIcon = ratingMeta?.icon ?? CheckCircle2;
  const fitReasonText = result?.fit_reason || result?.rating_reason || '';
  const fitBadgeText = result?.fit_rating_label || result?.lab_fit_rating || '';
  const disclaimerText = result?.disclaimer || labels.disclaimer;

  return (
    <section id="check-my-thali" className="scroll-mt-24 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#2D6A4F] tracking-wide mb-1.5">
            Visual Meal Review
          </p>
          <h2 className="text-2xl font-semibold text-[#1B4332] tracking-tight">
            Check My Thali
          </h2>
          <p className="text-sm text-[#4B6358] mt-1">
            Snap or upload an Indian meal plate to check fit against your{' '}
            {hasTimeline ? 'analyzed lab trends' : 'nutrition profile'}
            <span aria-hidden="true"> · </span>
            {profile.dietaryPreference}
            {profile.dosha !== 'None' && (
              <>
                <span aria-hidden="true"> · </span>
                {profile.dosha} Dosha
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {/* Synced Global Language Switcher */}
          <div
            role="group"
            aria-label="Language switcher"
            className="inline-flex items-center p-0.5 bg-[#EAF3EE] border border-[#CFE0D7] rounded-lg"
          >
            <Globe className="w-3.5 h-3.5 text-[#2D6A4F] ml-2 mr-1 shrink-0" />
            {LANGUAGE_OPTIONS.map((opt) => {
              const active = profile.language === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isTranslating || isChecking}
                  onClick={() => onSwitchLanguage(opt.value)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                    active
                      ? 'bg-[#1B4332] text-white'
                      : 'text-[#334B40] hover:text-[#1B4332]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void handleLoadSampleThali()}
            disabled={isLoadingSample || isChecking}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#1B4332] bg-[#EAF3EE] hover:bg-[#DCECE3] border border-[#BFD5C9] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
          >
            {isLoadingSample ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2D6A4F]" />
            ) : (
              <Utensils className="w-3.5 h-3.5 text-[#2D6A4F]" />
            )}
            Try Sample Thali Photo
          </button>

          {mealImage && (
            <button
              type="button"
              onClick={onCheckThali}
              disabled={isChecking || isTranslating}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              {isChecking ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Checking Plate…
                </>
              ) : (
                <>
                  <Camera className="w-3.5 h-3.5" />
                  Check Against My Labs
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Main Card */}
      <div className="bg-white border border-[#D5E4DC] rounded-xl p-6">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Upload / Photo Preview */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            {!mealImage ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  void handleFile(e.dataTransfer.files?.[0]);
                }}
                className={`flex-1 min-h-[260px] rounded-xl border border-dashed p-6 flex flex-col items-center justify-center text-center transition-colors ${
                  isDragging
                    ? 'bg-[#EAF3EE] border-[#2D6A4F]'
                    : 'bg-[#F8FCFA] border-[#BFD5C9]'
                }`}
              >
                <div className="w-12 h-12 rounded-lg bg-[#EAF3EE] border border-[#D5E4DC] flex items-center justify-center mb-3">
                  <Camera className="w-5 h-5 text-[#2D6A4F]" />
                </div>
                <p className="text-sm font-semibold text-[#1B4332]">
                  Upload or snap a meal photo
                </p>
                <p className="text-xs text-[#597166] mt-1 max-w-xs leading-relaxed">
                  {result
                    ? labels.restoredNote
                    : 'Supports JPG, PNG, or WebP (up to 7 MB) — or test with our sample Indian thali of dal, rice, roti, sabzi, and gulab jamun.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1B4332] bg-white hover:bg-[#EAF3EE] border border-[#BFD5C9] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[#2D6A4F]" />
                    Choose Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLoadSampleThali()}
                    disabled={isLoadingSample}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#2D6A4F] hover:bg-[#1B4332] rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-60"
                  >
                    {isLoadingSample ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Utensils className="w-3.5 h-3.5" />
                    )}
                    Try Sample Thali Photo
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col gap-3">
                <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden border border-[#D5E4DC] bg-[#EEF5F1]">
                  {!previewFailed ? (
                    <img
                      src={mealImage.previewUrl}
                      alt={
                        mealImage.isSample
                          ? 'Sample Indian thali with tadka dal, steamed white rice, chapati roti, mixed vegetable sabzi, raita, salad, and gulab jamun'
                          : `Uploaded meal photo: ${mealImage.fileName}`
                      }
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#4B6358] p-4 text-center bg-gradient-to-br from-[#EAF3EE] to-[#DCECE3]">
                      <Utensils className="w-8 h-8 text-[#2D6A4F]" />
                      <span className="text-xs font-medium">{mealImage.fileName}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-[#4B6358]">
                  <span className="truncate font-medium text-[#1B4332]">
                    {mealImage.isSample
                      ? 'Sample Thali · Dal, Rice, Roti, Sabzi, Gulab Jamun'
                      : mealImage.fileName}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isChecking || isTranslating}
                      className="px-2.5 py-1 text-xs font-medium text-[#1B4332] bg-[#F4F9F6] hover:bg-[#EAF3EE] border border-[#CFE0D7] rounded-md transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      Change
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectMealImage(null)}
                      disabled={isChecking || isTranslating}
                      aria-label="Remove meal photo"
                      className="p-1.5 text-[#597166] hover:text-[#B91C1C] hover:bg-[#FEF2F2] border border-[#CFE0D7] rounded-md transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right: Scannable Result Card / Empty / Loading */}
          <div className="lg:col-span-7 flex flex-col justify-between relative">
            {isChecking ? (
              <div className="flex-1 rounded-xl bg-[#F8FCFA] border border-[#DCE8E1] p-6 flex flex-col justify-center gap-4">
                <div className="flex items-center gap-2.5 text-sm font-medium text-[#1B4332]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#2D6A4F]" />
                  <span>
                    Inspecting your thali with{' '}
                    <span className="font-mono">gemini-4-carbon</span>…
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[64, 80, 56, 72, 92].map((w, idx) => (
                    <span
                      key={idx}
                      style={{ width: `${w}px` }}
                      className="h-6 rounded-full bg-[#E3EEE8] animate-pulse"
                    />
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="h-24 rounded-lg bg-[#E9F2ED] animate-pulse" />
                  <div className="h-24 rounded-lg bg-[#E9F2ED] animate-pulse" />
                </div>
              </div>
            ) : result && ratingMeta ? (
              <div className="flex-1 flex flex-col justify-between gap-5 relative">
                {isTranslating && (
                  <div
                    role="status"
                    className="absolute inset-0 z-10 rounded-xl bg-white/80 backdrop-blur-[1px] flex items-center justify-center"
                  >
                    <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#1B4332] text-white text-xs font-semibold shadow-sm">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#9AD1B3]" />
                      {UI_LABELS[profile.language]?.translating ?? 'Translating…'}
                    </div>
                  </div>
                )}

                <div className="space-y-4">
                  {/* Rating Banner */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3 pb-4 border-b border-[#E6EFEA]">
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-full border whitespace-nowrap shrink-0 w-fit ${ratingMeta.container}`}
                    >
                      <RatingIcon className="w-3.5 h-3.5 shrink-0" />
                      {fitBadgeText}
                    </span>
                    <p className="text-sm text-[#172A22] font-medium leading-snug">
                      {fitReasonText}
                    </p>
                  </div>

                  {/* Detected Items Pills */}
                  <div>
                    <p className="text-xs font-semibold text-[#4B6358] mb-2">
                      {labels.detected}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {result.detected_items.map((item, idx) => (
                        <span
                          key={`${item}-${idx}`}
                          className="inline-flex items-center px-3 py-1 text-xs font-medium text-[#1B4332] bg-[#EAF3EE] border border-[#CFE0D7] rounded-full"
                        >
                          {item}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* Two Short Bullet Groups */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="rounded-xl bg-[#F4FBF7] border border-[#CEE5D8] p-4 space-y-2.5">
                      <h3 className="text-xs font-semibold text-[#1B4332] flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#2D6A4F] shrink-0" />
                        {labels.whatWorks}
                      </h3>
                      <ul className="space-y-2">
                        {result.what_works.map((bullet, idx) => (
                          <li
                            key={idx}
                            className="text-[13px] text-[#2F473C] leading-snug pl-3.5 relative"
                          >
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-[#2D6A4F] absolute left-0 top-[7px]"
                            />
                            {renderBulletWithLeadIn(bullet)}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-xl bg-[#FFFBF2] border border-[#F2DCAD] p-4 space-y-2.5">
                      <h3 className="text-xs font-semibold text-[#7C4A03] flex items-center gap-1.5">
                        <ArrowLeftRight className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                        {labels.watchOut}
                      </h3>
                      <ul className="space-y-2">
                        {result.watch_out_swaps.map((bullet, idx) => (
                          <li
                            key={idx}
                            className="text-[13px] text-[#4E3A19] leading-snug pl-3.5 relative"
                          >
                            <span
                              aria-hidden="true"
                              className="w-1.5 h-1.5 rounded-full bg-[#B45309] absolute left-0 top-[7px]"
                            />
                            {renderBulletWithLeadIn(bullet)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                {/* Non-diagnostic Footer */}
                <div className="pt-3 border-t border-[#E6EFEA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#597166]">
                  <span>{disclaimerText}</span>
                  <span className="font-mono text-[11px] text-[#6B8277]">
                    {result.language} · gemini-4-carbon
                  </span>
                </div>
              </div>
            ) : (
              <div className="flex-1 rounded-xl bg-[#F8FCFA] border border-[#E2ECE7] p-6 flex flex-col items-center justify-center text-center min-h-[260px]">
                <div className="w-11 h-11 rounded-lg bg-[#EAF3EE] border border-[#D5E4DC] flex items-center justify-center mb-3">
                  <Sparkles className="w-5 h-5 text-[#2D6A4F]" />
                </div>
                <p className="text-sm font-semibold text-[#1B4332]">
                  {mealImage
                    ? 'Photo ready — check how this plate fits your labs'
                    : 'See instant Indian plate swaps matched to your blood work'}
                </p>
                <p className="text-xs text-[#597166] mt-1.5 max-w-md leading-relaxed">
                  {hasTimeline
                    ? `Uses your analyzed Health Timeline, ${profile.dietaryPreference} preference${profile.dosha !== 'None' ? `, and ${profile.dosha} Dosha` : ''} to spot plate items and suggest practical swaps in ${profile.language}.`
                    : `No lab reports needed to start — evaluates your plate for ${profile.dietaryPreference}${profile.dosha !== 'None' ? ` and ${profile.dosha} Dosha` : ''} in ${profile.language}.`}
                </p>

                {mealImage && (
                  <button
                    type="button"
                    onClick={onCheckThali}
                    disabled={isChecking}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <Camera className="w-4 h-4" />
                    Check Against My Labs
                  </button>
                )}

                <p className="text-[11px] text-[#6B8277] mt-5">
                  {UI_LABELS[profile.language]?.disclaimer ??
                    'Educational nutrition estimate — not medical advice.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

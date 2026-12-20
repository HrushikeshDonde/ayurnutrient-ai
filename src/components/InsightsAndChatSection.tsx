import React, { useState } from 'react';
import {
  AlertTriangle,
  ClipboardCheck,
  HelpCircle,
  Loader2,
  MessageSquare,
  Send,
  Utensils,
} from 'lucide-react';
import LiveVoiceConsult from './LiveVoiceConsult';
import type {
  ApiTraceEntry,
  ChatMessage,
  NutritionInsights,
  PatientProfile,
  PreferredLanguage,
  TimelineRow,
} from '../types';

interface InsightsAndChatSectionProps {
  insights: NutritionInsights | null;
  profile: PatientProfile;
  timeline: TimelineRow[];
  isGeneratingInsights: boolean;
  messages: ChatMessage[];
  isSendingChat: boolean;
  hasTimeline: boolean;
  onSwitchLanguage: (lang: PreferredLanguage) => void;
  onSendMessage: (text: string) => void;
  onPushTrace: (entry: Omit<ApiTraceEntry, 'id' | 'timestamp'>) => void;
}

const LANGUAGE_TABS: Array<{ value: PreferredLanguage; label: string }> = [
  { value: 'English', label: 'English' },
  { value: 'Hindi', label: 'हिन्दी (Hindi)' },
  { value: 'Marathi', label: 'मराठी (Marathi)' },
];

const STARTER_PROMPTS: Record<PreferredLanguage, string[]> = {
  English: [
    'Which Indian breakfast swaps fit my HbA1c and Vitamin D goals?',
    'Why was my Ferritin value not compared?',
    'How should I prepare for my next dietitian visit?',
  ],
  Hindi: [
    'मेरे HbA1c और विटामिन D के लिए कौन सा भारतीय नाश्ता बेहतर रहेगा?',
    'मेरी Ferritin रिपोर्ट की तुलना क्यों नहीं की गई?',
    'मैं अपने आहार विशेषज्ञ से क्या सवाल पूछूँ?',
  ],
  Marathi: [
    'माझ्या HbA1c आणि व्हिटॅमिन D साठी कोणता मराठी नाश्ता योग्य राहील?',
    'माझ्या Ferritin रिपोर्टची तुलना का केली गेली नाही?',
    'आहारतज्ज्ञांना मी कोणत्या गोष्टी विचाराव्यात?',
  ],
};

export default function InsightsAndChatSection({
  insights,
  profile,
  timeline,
  isGeneratingInsights,
  messages,
  isSendingChat,
  hasTimeline,
  onSwitchLanguage,
  onSendMessage,
  onPushTrace,
}: InsightsAndChatSectionProps) {
  const [draft, setDraft] = useState('');

  if (!hasTimeline) {
    return null;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || isSendingChat) return;
    onSendMessage(trimmed);
    setDraft('');
  };

  const starters = STARTER_PROMPTS[profile.language];

  return (
    <section id="insights" className="scroll-mt-24 space-y-8">
      {/* Header & Live Language Switcher */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#2D6A4F] tracking-wide mb-1.5">
            03. Context-Aware Nutrition Insights
          </p>
          <h2 className="text-2xl font-semibold text-[#1B4332] tracking-tight">
            Adaptive nutrition &amp; consultation brief
          </h2>
          <p className="text-sm text-[#4B6358] mt-1">
            Tailored for {profile.dietaryPreference}
            <span aria-hidden="true"> · </span>
            {profile.nutritionGoal}
            {profile.dosha !== 'None' && (
              <>
                <span aria-hidden="true"> · </span>
                {profile.dosha} Dosha context
              </>
            )}
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 bg-[#E7F0EB] rounded-lg border border-[#D5E4DC] self-start md:self-auto"
          role="group"
          aria-label="Switch insight language"
        >
          {LANGUAGE_TABS.map((tab) => {
            const active = profile.language === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                disabled={isGeneratingInsights}
                onClick={() => onSwitchLanguage(tab.value)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                  active
                    ? 'bg-[#1B4332] text-white'
                    : 'text-[#334B40] hover:text-[#1B4332]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Loading skeleton */}
      {isGeneratingInsights && (
        <div className="bg-white border border-[#D5E4DC] rounded-xl p-6 flex items-center gap-3 text-sm text-[#1B4332]">
          <Loader2 className="w-4 h-4 animate-spin text-[#2D6A4F] shrink-0" />
          <span>
            Generating structured nutrition insights in {profile.language}…
          </span>
        </div>
      )}

      {/* Headline Summary */}
      {insights && !isGeneratingInsights && (
        <>
          <div className="bg-[#EAF3EE] border border-[#CFE0D7] rounded-xl px-5 py-4">
            <p className="text-sm font-medium text-[#1B4332] leading-relaxed">
              {insights.summary_headline}
            </p>
          </div>

          {/* 4 Scannable Cards (3–4 short bullets each) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {(
              [
                {
                  key: 'observations',
                  title:
                    insights.confirmed_observations.title ||
                    'Confirmed Report Observations',
                  bullets: insights.confirmed_observations.bullets,
                  icon: ClipboardCheck,
                  tone: 'default' as const,
                },
                {
                  key: 'nutrition',
                  title:
                    insights.nutrition_considerations.title ||
                    'Nutrition & Lifestyle Considerations',
                  bullets: insights.nutrition_considerations.bullets,
                  icon: Utensils,
                  tone: 'default' as const,
                },
                {
                  key: 'missing',
                  title:
                    insights.missing_uncertain.title ||
                    'Missing / Uncertain Information',
                  bullets: insights.missing_uncertain.bullets,
                  icon: AlertTriangle,
                  tone: 'amber' as const,
                },
                {
                  key: 'questions',
                  title:
                    insights.dietitian_questions.title ||
                    'Questions to Ask Your Dietitian',
                  bullets: insights.dietitian_questions.bullets,
                  icon: HelpCircle,
                  tone: 'default' as const,
                },
              ]
            ).map((card) => {
              const Icon = card.icon;
              const isAmber = card.tone === 'amber';
              return (
                <article
                  key={card.key}
                  className={`bg-white border rounded-xl p-6 flex flex-col ${
                    isAmber ? 'border-[#E6D5B0]' : 'border-[#D5E4DC]'
                  }`}
                >
                  <div
                    className={`flex items-center gap-2.5 pb-3.5 mb-4 border-b ${
                      isAmber ? 'border-[#F1E6CE]' : 'border-[#E6EFEA]'
                    }`}
                  >
                    <Icon
                      className={`w-5 h-5 shrink-0 ${
                        isAmber ? 'text-[#B45309]' : 'text-[#2D6A4F]'
                      }`}
                    />
                    <h3
                      className={`text-base font-semibold ${
                        isAmber ? 'text-[#78350F]' : 'text-[#1B4332]'
                      }`}
                    >
                      {card.title}
                    </h3>
                  </div>
                  <ul className="space-y-3">
                    {card.bullets.map((raw, idx) => {
                      const clean = raw.replace(/^[-•*]\s*/, '').trim();
                      const match = clean.match(/^([^:：]{2,48})[:：]\s*(.+)$/);
                      return (
                        <li
                          key={idx}
                          className={`flex items-start gap-2.5 text-sm leading-snug ${
                            isAmber ? 'text-[#5C462A]' : 'text-[#334B40]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`mt-2 w-1.5 h-1.5 rounded-full shrink-0 ${
                              isAmber ? 'bg-[#B45309]' : 'bg-[#2D6A4F]'
                            }`}
                          />
                          <span>
                            {match ? (
                              <>
                                <strong
                                  className={`font-semibold ${
                                    isAmber ? 'text-[#78350F]' : 'text-[#172A22]'
                                  }`}
                                >
                                  {match[1]}:
                                </strong>{' '}
                                {match[2]}
                              </>
                            ) : (
                              clean
                            )}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Multilingual Follow-Up Chat */}
      <div id="chat" className="scroll-mt-24 bg-white border border-[#D5E4DC] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E6EFEA] bg-[#F8FCFA] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <MessageSquare className="w-4 h-4 text-[#2D6A4F] shrink-0" />
            <h3 className="text-base font-semibold text-[#1B4332]">
              Multilingual Follow-Up Q&amp;A
            </h3>
          </div>
          <span className="text-xs text-[#597166]">
            Ask in English, हिन्दी, or मराठी · Grounded in your extracted timeline
          </span>
        </div>

        <div className="p-6 space-y-5">
          {/* Real-time Live Voice Consultation (gemini-live-1 + Ephemeral Token) */}
          <LiveVoiceConsult
            timeline={timeline}
            profile={profile}
            onPushTrace={onPushTrace}
          />

          {/* Starter chips */}
          {messages.length === 0 && (
            <div className="space-y-2.5">
              <p className="text-xs text-[#597166]">
                Try a suggested question or type your own below:
              </p>
              <div className="flex flex-wrap gap-2">
                {starters.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={isSendingChat}
                    onClick={() => onSendMessage(prompt)}
                    className="text-left text-xs text-[#1B4332] bg-[#F4F9F6] hover:bg-[#EAF3EE] border border-[#D5E4DC] rounded-lg px-3 py-2 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Conversation messages */}
          {messages.length > 0 && (
            <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${
                    msg.role === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#1B4332] text-white'
                        : 'bg-[#F4F9F6] text-[#172A22] border border-[#D5E4DC]'
                    }`}
                  >
                    <p className="text-[10px] opacity-70 mb-1">
                      {msg.role === 'user' ? 'You' : 'AyurNutrient AI'} · {msg.timestamp}
                    </p>
                    {msg.content}
                  </div>
                </div>
              ))}
              {isSendingChat && (
                <div className="flex justify-start">
                  <div className="bg-[#F4F9F6] border border-[#D5E4DC] rounded-xl px-4 py-3 text-sm text-[#4B6358] inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2D6A4F]" />
                    Preparing grounded reply…
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Input form */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2.5 pt-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                profile.language === 'Hindi'
                  ? 'अपनी रिपोर्ट या आहार के बारे में सवाल पूछें…'
                  : profile.language === 'Marathi'
                    ? 'तुमच्या रिपोर्ट किंवा आहाराबद्दल प्रश्न विचारा…'
                    : 'Ask a follow-up question about your timeline or meal choices…'
              }
              disabled={isSendingChat}
              className="flex-1 h-11 px-4 text-sm text-[#172A22] bg-[#F8FCFA] border border-[#CFE0D7] rounded-lg focus:bg-white focus:border-[#2D6A4F] transition-colors disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!draft.trim() || isSendingChat}
              className="h-11 px-4 rounded-lg bg-[#2D6A4F] hover:bg-[#1B4332] text-white text-sm font-semibold transition-colors inline-flex items-center gap-2 shrink-0 cursor-pointer disabled:bg-[#9FB5AA] disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  );
}

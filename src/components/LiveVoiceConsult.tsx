import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Send,
  Volume2,
} from 'lucide-react';
import {
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import type {
  ApiTraceEntry,
  LiveTranscriptItem,
  PatientProfile,
  TimelineRow,
} from '../types';

type VoiceStatus =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'error';

interface LiveVoiceConsultProps {
  timeline: TimelineRow[];
  profile: PatientProfile;
  onPushTrace: (entry: Omit<ApiTraceEntry, 'id' | 'timestamp'>) => void;
}

const TARGET_INPUT_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

function nowTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function downsampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === TARGET_INPUT_RATE) {
    return input;
  }
  const ratio = sourceRate / TARGET_INPUT_RATE;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const result = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j++) {
      sum += input[j];
      count++;
    }
    result[i] = count > 0 ? sum / count : input[start] ?? 0;
  }
  return result;
}

function float32ToPcm16Base64(samples: Float32Array): string {
  const buffer = new ArrayBuffer(samples.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleCount = Math.floor(byteLength / 2);
  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = view.getInt16(i * 2, true) / 32768;
  }
  return float32;
}

function buildSystemInstruction(
  timeline: TimelineRow[],
  profile: PatientProfile
): string {
  const timelineLines =
    timeline.length > 0
      ? timeline.map((row) => {
          if (row.hasUncertain && row.recent?.isUncertain) {
            return `- ${row.displayName}: Latest value is UNREADABLE / UNCERTAIN (${row.recent.uncertaintyReason || 'blurry report'}). NEVER guess a number; advise manual verification on the printed lab sheet.`;
          }
          if (row.unitMismatch) {
            return `- ${row.displayName}: UNIT MISMATCH across reports (${row.unitsFound.join(' vs ')}). Do NOT compare numerically; advise verifying with the lab.`;
          }
          const earliest = row.earliest
            ? `${row.earliest.valueRaw} ${row.earliest.unit}`.trim()
            : 'N/A';
          const recent = row.recent
            ? `${row.recent.valueRaw} ${row.recent.unit}`.trim()
            : 'N/A';
          return `- ${row.displayName}: ${earliest} → ${recent} (Latest status: ${row.latestStatus})`;
        })
      : ['- No lab reports analyzed yet. Provide balanced general Indian nutrition education.'];

  const languageRule =
    profile.language === 'Hindi'
      ? 'Respond naturally in spoken Devanagari Hindi (हिन्दी). Keep medical biomarker names (like HbA1c, Vitamin D) clear.'
      : profile.language === 'Marathi'
        ? 'Respond naturally in spoken Devanagari Marathi (मराठी). Keep medical biomarker names (like HbA1c, Vitamin D) clear.'
        : 'Respond naturally in warm, plain everyday English.';

  return [
    'You are AyurNutrient AI, a calm, friendly real-time voice nutrition assistant for Indian users.',
    `Preferred Language: ${profile.language}. ${languageRule}`,
    `Patient Profile: Dietary Preference=${profile.dietaryPreference}, Nutrition Goal=${profile.nutritionGoal}, Optional Ayurvedic Dosha=${profile.dosha}.`,
    'If the patient switches language while speaking, reply naturally in the language they just spoke.',
    '',
    'Verified Health Timeline Summary (STRICT SOURCE OF TRUTH — NEVER invent numbers):',
    ...timelineLines,
    '',
    'Strict Safety & Voice Style Rules:',
    '1. Keep every spoken reply concise (2–3 natural sentences max) so the conversation feels brisk and human.',
    '2. Educational & nutrition support only — NEVER diagnose diseases, prescribe medicines, or recommend supplement doses.',
    '3. Respect dietary preference strictly (no meat/eggs for Vegetarian/Vegan, no dairy for Vegan) and gently honor optional Dosha balance when relevant.',
    '4. Always advise consulting a qualified doctor or registered dietitian for clinical decisions.',
  ].join('\n');
}

export default function LiveVoiceConsult({
  timeline,
  profile,
  onPushTrace,
}: LiveVoiceConsultProps) {
  const [status, setStatus] = useState<VoiceStatus>('idle');
  const [sessionMode, setSessionMode] = useState<'voice' | 'text'>('voice');
  const [isMuted, setIsMuted] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveAiDraft, setLiveAiDraft] = useState('');
  const [textDraft, setTextDraft] = useState('');

  const sessionRef = useRef<Session | null>(null);
  const isSessionOpenRef = useRef(false);
  const userEndedRef = useRef(false);
  const didRecordErrorRef = useRef(false);
  const connectAttemptRef = useRef(0);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isMutedRef = useRef(false);
  const isUnmountedRef = useRef(false);
  const sessionStartRef = useRef<number>(0);
  const turnCountRef = useRef(0);
  const pendingUserRef = useRef('');
  const pendingAiRef = useRef('');
  const hadOutputTranscriptRef = useRef(false);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const levelThrottleRef = useRef(0);
  const didLogSessionEndRef = useRef(false);
  const queuedTextRef = useRef<string | null>(null);
  const sessionModeRef = useRef<'voice' | 'text'>('voice');

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [transcripts, liveUserDraft, liveAiDraft]);

  const stopPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const commitTurn = useCallback((role: 'user' | 'assistant') => {
    const ref = role === 'user' ? pendingUserRef : pendingAiRef;
    const text = ref.current.trim();
    if (!text) return;
    ref.current = '';
    if (role === 'user') {
      setLiveUserDraft('');
    } else {
      setLiveAiDraft('');
      hadOutputTranscriptRef.current = false;
    }
    turnCountRef.current += 1;
    setTranscripts((prev) => [
      ...prev,
      {
        id: `${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role,
        text,
        timestamp: nowTimeLabel(),
      },
    ]);
  }, []);

  const cleanupMediaAndSession = useCallback(() => {
    stopPlayback();
    isSessionOpenRef.current = false;

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceNodeRef.current = null;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => undefined);
      inputCtxRef.current = null;
    }

    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => undefined);
      outputCtxRef.current = null;
    }

    if (sessionRef.current) {
      const activeSession = sessionRef.current;
      sessionRef.current = null;
      try {
        activeSession.close();
      } catch {
        // ignore already-closed session
      }
    }

    setMicLevel(0);
  }, [stopPlayback]);

  const handleEndCall = useCallback(() => {
    commitTurn('user');
    commitTurn('assistant');

    const startedAt = sessionStartRef.current;
    const durationMs = startedAt > 0 ? Date.now() - startedAt : 0;

    if (startedAt > 0 && !didLogSessionEndRef.current) {
      didLogSessionEndRef.current = true;
      onPushTrace({
        endpoint: 'live:gemini-live-1',
        label: 'Live Voice Consult ended',
        model: 'gemini-live-1',
        status: 'success',
        httpStatus: 1000,
        durationMs,
        payloadSummary: `${Math.round(durationMs / 1000)}s call · ${turnCountRef.current} transcript turn(s)`,
        rawJson: {
          event: 'session_ended',
          model: 'gemini-live-1',
          apiVersion: 'v1beta',
          durationMs,
          transcriptTurns: turnCountRef.current,
          language: profile.language,
        },
      });
    }

    userEndedRef.current = true;
    connectAttemptRef.current += 1;
    sessionStartRef.current = 0;
    cleanupMediaAndSession();
    setIsMuted(false);
    isMutedRef.current = false;
    setStatus('idle');
  }, [cleanupMediaAndSession, commitTurn, onPushTrace, profile.language]);

  useEffect(() => {
    isUnmountedRef.current = false;
    return () => {
      isUnmountedRef.current = true;
      userEndedRef.current = true;
      cleanupMediaAndSession();
    };
  }, [cleanupMediaAndSession]);

  const schedulePcmPlayback = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => undefined);
    }

    const pcmSamples = base64Pcm16ToFloat32(base64Audio);
    if (pcmSamples.length === 0) return;

    const buffer = ctx.createBuffer(1, pcmSamples.length, OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(pcmSamples);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
      source.disconnect();
      if (
        activeSourcesRef.current.size === 0 &&
        !isUnmountedRef.current &&
        isSessionOpenRef.current
      ) {
        setStatus('listening');
      }
    };

    setStatus('speaking');
    source.start(startAt);
  }, []);

  const sendTextTurn = useCallback(
    (text: string) => {
      const activeSession = sessionRef.current;
      if (!activeSession || !isSessionOpenRef.current) return;
      stopPlayback();
      commitTurn('assistant');
      turnCountRef.current += 1;
      setTranscripts((prev) => [
        ...prev,
        {
          id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: 'user',
          text,
          timestamp: nowTimeLabel(),
        },
      ]);
      activeSession.sendRealtimeInput({ text });
    },
    [commitTurn, stopPlayback]
  );

  const connectSession = useCallback(
    async (mode: 'voice' | 'text', initialText?: string) => {
      const attemptId = ++connectAttemptRef.current;
      userEndedRef.current = false;
      didRecordErrorRef.current = false;
      isSessionOpenRef.current = false;
      setErrorMsg(null);
      setSessionMode(mode);
      sessionModeRef.current = mode;
      setStatus('connecting');
      setTranscripts([]);
      setLiveUserDraft('');
      setLiveAiDraft('');
      pendingUserRef.current = '';
      pendingAiRef.current = '';
      hadOutputTranscriptRef.current = false;
      turnCountRef.current = 0;
      didLogSessionEndRef.current = false;
      queuedTextRef.current = initialText ?? null;

      const startAttemptMs = Date.now();
      let micStream: MediaStream | null = null;
      let modelName = 'gemini-live-1';

      const startMicStreaming = () => {
        if (!inputCtxRef.current || !streamRef.current || processorRef.current) {
          return;
        }
        const ctx = inputCtxRef.current;
        const source = ctx.createMediaStreamSource(streamRef.current);
        const processor = ctx.createScriptProcessor(4096, 1, 1);

        sourceNodeRef.current = source;
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          const activeSession = sessionRef.current;
          if (!activeSession || !isSessionOpenRef.current) return;

          const inputData = event.inputBuffer.getChannelData(0);

          if (isMutedRef.current) {
            if (Date.now() - levelThrottleRef.current > 100) {
              levelThrottleRef.current = Date.now();
              setMicLevel(0);
            }
            return;
          }

          let sumSq = 0;
          for (let i = 0; i < inputData.length; i += 4) {
            sumSq += inputData[i] * inputData[i];
          }
          const rms = Math.sqrt(sumSq / Math.max(1, inputData.length / 4));
          if (Date.now() - levelThrottleRef.current > 90) {
            levelThrottleRef.current = Date.now();
            setMicLevel(Math.min(1, rms * 6));
          }

          const pcm16k = downsampleTo16k(inputData, ctx.sampleRate);
          const base64 = float32ToPcm16Base64(pcm16k);
          try {
            activeSession.sendRealtimeInput({
              audio: {
                mimeType: 'audio/pcm;rate=16000',
                data: base64,
              },
            });
          } catch (sendErr) {
            console.warn('[LiveVoiceConsult] audio send skipped:', sendErr);
          }
        };

        source.connect(processor);
        processor.connect(ctx.destination);
      };

      const recordFatalError = (
        label: string,
        message: string,
        httpStatus: number,
        rawJson: Record<string, unknown>
      ) => {
        if (isUnmountedRef.current || connectAttemptRef.current !== attemptId) {
          return;
        }
        didRecordErrorRef.current = true;
        setErrorMsg(message);
        setStatus('error');
        onPushTrace({
          endpoint: 'live:gemini-live-1',
          label,
          model: modelName,
          status: 'error',
          httpStatus,
          durationMs: Date.now() - startAttemptMs,
          errorMessage: message,
          rawJson,
        });
      };

      try {
        // 1. For voice mode, verify an audioinput device exists before calling getUserMedia
        if (mode === 'voice') {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error(
              'Microphone access is not supported in this browser. Use the text input below to test the Live Consult session instead.'
            );
          }

          if (navigator.mediaDevices.enumerateDevices) {
            try {
              const devices = await navigator.mediaDevices.enumerateDevices();
              const hasMic = devices.some((d) => d.kind === 'audioinput');
              if (!hasMic) {
                const err = new Error('NO_AUDIO_INPUT');
                err.name = 'NotFoundError';
                throw err;
              }
            } catch (enumErr) {
              if (enumErr instanceof Error && enumErr.name === 'NotFoundError') {
                throw enumErr;
              }
            }
          }

          micStream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video: false,
          });
          if (connectAttemptRef.current !== attemptId || isUnmountedRef.current) {
            for (const t of micStream.getTracks()) t.stop();
            return;
          }
          streamRef.current = micStream;
        }

        // 2. Mint single-use ephemeral token on server (GEMINI_API_KEY stays server-side)
        const tokenResp = await fetch('/api/live-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        });
        const tokenData = await tokenResp.json();
        if (tokenData?.trace) {
          onPushTrace(tokenData.trace);
        }
        if (!tokenResp.ok || !tokenData?.token) {
          throw new Error(
            tokenData?.error ||
              `Could not mint Live Voice token (${tokenResp.status}).`
          );
        }
        if (connectAttemptRef.current !== attemptId || isUnmountedRef.current) {
          return;
        }

        const token = String(tokenData.token);
        modelName = String(tokenData.model || 'gemini-live-1');
        const apiVersion = 'v1beta';

        // 3. Prepare AudioContexts (native input rate resampled cleanly to 16kHz, 24kHz playback)
        if (mode === 'voice') {
          const inputCtx = new AudioContext();
          inputCtxRef.current = inputCtx;
          if (inputCtx.state === 'suspended') {
            await inputCtx.resume();
          }
        }

        let outputCtx: AudioContext;
        try {
          outputCtx = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
        } catch {
          outputCtx = new AudioContext();
        }
        outputCtxRef.current = outputCtx;
        nextStartTimeRef.current = outputCtx.currentTime;
        if (outputCtx.state === 'suspended') {
          await outputCtx.resume();
        }

        // 4. Initialize @google/genai SDK with ephemeral token & pinned v1beta
        const liveAi = new GoogleGenAI({
          apiKey: token,
          httpOptions: { apiVersion },
        });

        const systemInstruction = buildSystemInstruction(timeline, profile);

        const session = await liveAi.live.connect({
          model: modelName,
          config: {
            responseModalities: [Modality.AUDIO],
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.MINIMAL,
            },
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: 'Aoede',
                },
              },
            },
            systemInstruction,
            inputAudioTranscription: {},
            outputAudioTranscription: {},
          },
          callbacks: {
            onopen: () => {
              if (
                isUnmountedRef.current ||
                connectAttemptRef.current !== attemptId
              ) {
                return;
              }
              isSessionOpenRef.current = true;
              sessionStartRef.current = Date.now();
              setStatus('listening');
              if (sessionModeRef.current === 'voice') {
                startMicStreaming();
              }
              onPushTrace({
                endpoint: 'live:gemini-live-1',
                label: `Live ${
                  sessionModeRef.current === 'voice' ? 'Voice' : 'Text'
                } session connected (${profile.language})`,
                model: modelName,
                status: 'success',
                httpStatus: 101,
                durationMs: Date.now() - startAttemptMs,
                payloadSummary: `GenAI SDK v1beta · ${sessionModeRef.current.toUpperCase()} · AUDIO out · ${profile.dietaryPreference} · ${timeline.length} biomarkers`,
                rawJson: {
                  event: 'onopen',
                  sdk: '@google/genai',
                  mode: sessionModeRef.current,
                  model: modelName,
                  apiVersion,
                  responseModalities: ['AUDIO'],
                  thinkingLevel: 'MINIMAL',
                  transcriptions: [
                    'inputAudioTranscription',
                    'outputAudioTranscription',
                  ],
                  language: profile.language,
                  timelineCount: timeline.length,
                },
              });
            },
            onmessage: (msg: LiveServerMessage) => {
              if (
                isUnmountedRef.current ||
                connectAttemptRef.current !== attemptId
              ) {
                return;
              }
              const sc = msg.serverContent;
              if (!sc) return;

              if (sc.interrupted) {
                stopPlayback();
                commitTurn('assistant');
                setStatus('listening');
              }

              if (sc.inputTranscription?.text) {
                if (pendingAiRef.current.trim()) {
                  commitTurn('assistant');
                }
                pendingUserRef.current += sc.inputTranscription.text;
                setLiveUserDraft(pendingUserRef.current);
              }

              if (sc.outputTranscription?.text) {
                if (pendingUserRef.current.trim()) {
                  commitTurn('user');
                }
                hadOutputTranscriptRef.current = true;
                pendingAiRef.current += sc.outputTranscription.text;
                setLiveAiDraft(pendingAiRef.current);
              }

              for (const part of sc.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  if (pendingUserRef.current.trim()) {
                    commitTurn('user');
                  }
                  schedulePcmPlayback(part.inlineData.data);
                } else if (part.text && !hadOutputTranscriptRef.current) {
                  pendingAiRef.current += part.text;
                  setLiveAiDraft(pendingAiRef.current);
                }
              }

              if (sc.turnComplete) {
                commitTurn('user');
                commitTurn('assistant');
              }
            },
            onerror: (ev: ErrorEvent) => {
              console.error('[LiveVoiceConsult] Live API error:', ev);
              if (
                isUnmountedRef.current ||
                connectAttemptRef.current !== attemptId ||
                userEndedRef.current
              ) {
                return;
              }
              const detail =
                ev?.message ||
                (ev?.error instanceof Error ? ev.error.message : '') ||
                'WebSocket error from Live API session.';
              recordFatalError(
                'Live Consult session error',
                `Live Consult error: ${detail}`,
                0,
                {
                  event: 'onerror',
                  model: modelName,
                  apiVersion,
                  message: detail,
                  type: ev?.type ?? 'error',
                }
              );
            },
            onclose: (ev: CloseEvent) => {
              const code = ev?.code ?? 1006;
              const reason = ev?.reason || '';
              console.warn('[LiveVoiceConsult] Live API closed:', {
                code,
                reason,
                wasClean: ev?.wasClean,
              });
              if (
                isUnmountedRef.current ||
                connectAttemptRef.current !== attemptId
              ) {
                return;
              }
              isSessionOpenRef.current = false;

              if (userEndedRef.current || code === 1000) {
                handleEndCall();
                return;
              }

              const detailText = reason
                ? `Live Consult closed (code ${code}: ${reason})`
                : `Live Consult closed unexpectedly (code ${code}${
                    code === 1006
                      ? ' — connection dropped or handshake rejected'
                      : ''
                  }).`;

              recordFatalError('Live Consult connection closed', detailText, code, {
                event: 'onclose',
                model: modelName,
                apiVersion,
                code,
                reason: reason || null,
                wasClean: ev?.wasClean ?? false,
              });
              cleanupMediaAndSession();
            },
          },
        });

        if (
          isUnmountedRef.current ||
          connectAttemptRef.current !== attemptId ||
          userEndedRef.current
        ) {
          try {
            session.close();
          } catch {
            // ignore
          }
          return;
        }

        sessionRef.current = session;
        isSessionOpenRef.current = true;

        if (queuedTextRef.current) {
          const pending = queuedTextRef.current;
          queuedTextRef.current = null;
          sendTextTurn(pending);
        }
      } catch (err) {
        if (micStream) {
          for (const t of micStream.getTracks()) t.stop();
        }
        cleanupMediaAndSession();
        if (
          isUnmountedRef.current ||
          connectAttemptRef.current !== attemptId ||
          didRecordErrorRef.current
        ) {
          return;
        }

        const errName = err instanceof Error ? err.name : '';
        const raw = err instanceof Error ? err.message : String(err);
        console.error('[LiveVoiceConsult] connect failed:', err);

        let friendly = raw;
        if (
          errName === 'NotFoundError' ||
          /Requested device not found|NO_AUDIO_INPUT|DevicesNotFoundError/i.test(raw)
        ) {
          friendly =
            'No microphone was found on this device. Please check your microphone connection and OS sound settings, or use the text box below to test the Live Consult session without a microphone.';
        } else if (
          errName === 'NotAllowedError' ||
          /Permission denied|NotAllowedError/i.test(raw)
        ) {
          friendly =
            'Microphone permission was denied. Please allow microphone access in your browser/OS settings, or use the text box below to continue without a microphone.';
        } else if (errName === 'NotReadableError') {
          friendly =
            'Your microphone is currently in use by another app. Close the other app or use the text box below instead.';
        }

        recordFatalError('Live Consult connect failed', friendly, 0, {
          event: 'connect_error',
          model: modelName,
          name: errName || 'Error',
          error: raw,
        });
      }
    },
    [
      timeline,
      profile,
      onPushTrace,
      cleanupMediaAndSession,
      commitTurn,
      handleEndCall,
      schedulePcmPlayback,
      sendTextTurn,
      stopPlayback,
    ]
  );

  const handleStartCall = useCallback(() => {
    void connectSession('voice');
  }, [connectSession]);

  const handleTextSubmit = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = textDraft.trim();
      if (!trimmed || status === 'connecting') return;
      setTextDraft('');

      if (sessionRef.current && isSessionOpenRef.current) {
        sendTextTurn(trimmed);
      } else {
        void connectSession('text', trimmed);
      }
    },
    [textDraft, status, sendTextTurn, connectSession]
  );

  const isActive =
    status === 'connecting' || status === 'listening' || status === 'speaking';

  return (
    <div className="rounded-xl border border-[#CFE0D7] bg-[#F4F9F6] p-4 sm:p-5 space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Radio
              className={`w-4 h-4 shrink-0 ${
                isActive ? 'text-[#2D6A4F]' : 'text-[#4B6358]'
              }`}
            />
            <h4 className="text-sm font-semibold text-[#1B4332]">
              Talk to AyurNutrient (Live Voice)
            </h4>
            {status === 'listening' && sessionMode === 'voice' && !isMuted && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#14532D] bg-[#DCEFE3] border border-[#A7D7BC] px-2.5 py-0.5 rounded-full whitespace-nowrap">
                Connected · Listening…
              </span>
            )}
            {status === 'listening' && sessionMode === 'text' && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#1B4332] bg-[#EAF3EE] border border-[#BFD5C9] px-2.5 py-0.5 rounded-full whitespace-nowrap">
                Connected · Text Session
              </span>
            )}
            {status === 'speaking' && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] bg-[#EAF3EE] border border-[#BFD5C9] px-2.5 py-0.5 rounded-full whitespace-nowrap">
                <Volume2 className="w-3 h-3" />
                Speaking…
              </span>
            )}
            {isActive && sessionMode === 'voice' && isMuted && (
              <span className="inline-flex items-center text-[11px] font-semibold text-[#8A4B08] bg-[#FEF3C7] border border-[#F5C563] px-2.5 py-0.5 rounded-full whitespace-nowrap">
                Muted
              </span>
            )}
          </div>
          <p className="text-xs text-[#597166] mt-0.5">
            Speak or type in {profile.language} · Uses your saved Health Timeline, {profile.dietaryPreference} diet
            {profile.dosha !== 'None' ? `, and ${profile.dosha} Dosha` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isActive ? (
            <button
              type="button"
              onClick={handleStartCall}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B4332] hover:bg-[#143326] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <Mic className="w-3.5 h-3.5" />
              Start Live Voice Consult
            </button>
          ) : (
            <>
              {sessionMode === 'voice' && (
                <button
                  type="button"
                  onClick={() => setIsMuted((prev) => !prev)}
                  disabled={status === 'connecting'}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                    isMuted
                      ? 'bg-[#FEF3C7] border-[#F5C563] text-[#8A4B08]'
                      : 'bg-white border-[#BFD5C9] text-[#1B4332] hover:bg-[#EAF3EE]'
                  }`}
                >
                  {isMuted ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" />
                      Unmute
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5 text-[#2D6A4F]" />
                      Mute
                    </>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={handleEndCall}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-[#991B1B] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                End Call
              </button>
            </>
          )}
        </div>
      </div>

      {/* Connecting state / Live Mic Level Meter */}
      {status === 'connecting' && (
        <div className="flex items-center gap-2 text-xs text-[#1B4332] bg-white border border-[#DCE8E1] rounded-lg px-3.5 py-2.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#2D6A4F]" />
          <span>
            Requesting ephemeral token &amp; connecting to{' '}
            <span className="font-mono">gemini-live-1</span>…
          </span>
        </div>
      )}

      {(status === 'listening' || status === 'speaking') && sessionMode === 'voice' && (
        <div className="flex items-center gap-3 bg-white border border-[#DCE8E1] rounded-lg px-3.5 py-2">
          <span className="text-[11px] font-medium text-[#4B6358] shrink-0 w-16">
            {isMuted ? 'Mic off' : status === 'speaking' ? 'AI voice' : 'Mic level'}
          </span>
          <div className="flex-1 h-2 bg-[#EAF3EE] rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-75 ${
                isMuted ? 'bg-[#CBD5CE]' : 'bg-[#2D6A4F]'
              }`}
              style={{
                width: isMuted
                  ? '0%'
                  : status === 'speaking'
                    ? '65%'
                    : `${Math.max(4, Math.round(micLevel * 100))}%`,
              }}
            />
          </div>
          <span className="text-[11px] text-[#597166] shrink-0 hidden sm:inline">
            Interrupt anytime to ask a new question
          </span>
        </div>
      )}

      {/* Error Message */}
      {errorMsg && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#F5C2C2] rounded-lg px-3.5 py-2.5 text-xs text-[#7F1D1D] flex items-start gap-2"
        >
          <AlertCircle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Live User & AI Transcripts */}
      {(transcripts.length > 0 || liveUserDraft || liveAiDraft) && (
        <div className="bg-white border border-[#D5E4DC] rounded-lg p-3.5 max-h-[240px] overflow-y-auto space-y-2.5">
          {transcripts.map((item) => (
            <div
              key={item.id}
              className={`text-xs leading-relaxed ${
                item.role === 'user' ? 'text-[#1B4332]' : 'text-[#334B40]'
              }`}
            >
              <span className="font-semibold">
                {item.role === 'user' ? 'You' : 'AyurNutrient AI'}
              </span>
              <span className="text-[#6B8277] mx-1.5">·</span>
              <span className="font-mono text-[10px] text-[#6B8277] mr-2">
                {item.timestamp}
              </span>
              <span>{item.text}</span>
            </div>
          ))}

          {liveUserDraft && (
            <div className="text-xs leading-relaxed text-[#1B4332]/85">
              <span className="font-semibold">You</span>
              <span className="text-[#6B8277] mx-1.5">·</span>
              <span className="italic">{liveUserDraft}</span>
            </div>
          )}

          {liveAiDraft && (
            <div className="text-xs leading-relaxed text-[#2D6A4F]">
              <span className="font-semibold">AyurNutrient AI</span>
              <span className="text-[#6B8277] mx-1.5">·</span>
              <span>{liveAiDraft}</span>
            </div>
          )}
          <div ref={transcriptEndRef} />
        </div>
      )}

      {/* Text-input fallback so users can test Live Consult even without a microphone */}
      <form
        onSubmit={handleTextSubmit}
        className="flex items-center gap-2 pt-1"
      >
        <input
          type="text"
          value={textDraft}
          onChange={(e) => setTextDraft(e.target.value)}
          disabled={status === 'connecting'}
          placeholder={
            isActive
              ? 'Or type a message into this live session…'
              : 'No mic? Type a question to start a text-only Live Consult…'
          }
          className="flex-1 h-9 px-3 text-xs text-[#172A22] bg-white border border-[#CFE0D7] rounded-lg focus:border-[#2D6A4F] focus:outline-none transition-colors disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!textDraft.trim() || status === 'connecting'}
          className="h-9 px-3.5 rounded-lg bg-[#2D6A4F] hover:bg-[#1B4332] text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:bg-[#9FB5AA] disabled:cursor-not-allowed"
        >
          <Send className="w-3.5 h-3.5" />
          <span>{isActive ? 'Send' : 'Ask Live'}</span>
        </button>
      </form>
    </div>
  );
}

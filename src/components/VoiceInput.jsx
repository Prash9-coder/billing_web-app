import { useEffect, useId, useRef } from 'react';
import { Mic, MicOff, Square } from 'lucide-react';
import { useState } from 'react';
import {
  normalizeSpokenForField,
  setNativeInputValue,
  startVoiceDictation,
  stopVoiceDictation,
  subscribeVoiceState
} from '../utils/voice.js';

/**
 * Drop-in `<input>` with an inline high-speed real-time Microphone button.
 * Supports text, title, telugu (`te-IN`), number, digits, aliases, upi, url, and search.
 */
export function VoiceInput({
  voiceKind = 'text',
  voiceLang,
  voiceLabel = '',
  wrapperClassName = '',
  className = '',
  compact = false,
  hideMic = false,
  onVoiceValue,
  onChange,
  value,
  type = 'text',
  ...rest
}) {
  const generatedId = useId();
  const fieldId = `voice-${generatedId}`;
  const inputRef = useRef(null);
  const baseValueRef = useRef('');
  const [voiceState, setVoiceState] = useState({ activeId: null, status: 'idle' });

  useEffect(() => {
    return subscribeVoiceState((s) => {
      setVoiceState(s);
    });
  }, []);

  const isListening = voiceState.activeId === fieldId && voiceState.status === 'listening';
  const effectiveLang = voiceLang || (voiceKind === 'telugu' ? 'te-IN' : 'en-IN');

  const applyValue = (nextValue) => {
    const el = inputRef.current;
    if (el) {
      setNativeInputValue(el, nextValue);
      onChange?.({ target: el, currentTarget: el });
    } else if (onChange) {
      onChange({ target: { value: nextValue }, currentTarget: { value: nextValue } });
    }
    onVoiceValue?.(nextValue);
  };

  const handleMicClick = () => {
    baseValueRef.current = String(value ?? inputRef.current?.value ?? '');
    inputRef.current?.focus();

    startVoiceDictation({
      id: fieldId,
      lang: effectiveLang,
      label: voiceLabel || rest.placeholder || 'Field',
      onInterim: (spoken) => {
        if (voiceKind === 'number') {
          const parsed = normalizeSpokenForField(spoken, 'number', baseValueRef.current);
          if (parsed !== '') applyValue(parsed);
          return;
        }
        const normalized = normalizeSpokenForField(
          spoken,
          voiceKind === 'aliases' ? 'aliases' : voiceKind,
          voiceKind === 'aliases' ? baseValueRef.current : ''
        );
        if (normalized !== '') {
          applyValue(normalized);
        }
      },
      onFinal: (spoken) => {
        const normalized = normalizeSpokenForField(
          spoken,
          voiceKind,
          voiceKind === 'aliases' ? baseValueRef.current : ''
        );
        if (normalized !== '') {
          applyValue(normalized);
        }
      }
    });
  };

  const noMicTypes = hideMic || type === 'date' || type === 'datetime-local' || type === 'checkbox' || type === 'file' || type === 'hidden';

  if (noMicTypes) {
    return (
      <input
        ref={inputRef}
        type={type}
        value={value}
        onChange={onChange}
        className={className}
        {...rest}
      />
    );
  }

  return (
    <div className={`relative ${wrapperClassName}`}>
      <input
        ref={inputRef}
        type={type}
        value={value}
        onChange={onChange}
        className={`${className} ${compact ? 'pr-8' : 'pr-10'} ${
          isListening ? 'border-rose-500 ring-2 ring-rose-300' : ''
        }`}
        {...rest}
      />
      <button
        type="button"
        onClick={handleMicClick}
        title={isListening ? 'Stop voice input' : `Speak ${voiceLabel || 'value'}`}
        aria-label={isListening ? 'Stop voice input' : `Speak ${voiceLabel || 'value'}`}
        className={`absolute top-1/2 -translate-y-1/2 flex items-center justify-center rounded-lg transition ${
          compact ? 'right-1 h-6 w-6' : 'right-1.5 h-7 w-7'
        } ${
          isListening
            ? 'animate-pulse bg-rose-600 text-white shadow-xs'
            : 'text-slate-400 hover:bg-teal-50 hover:text-teal-700'
        }`}
      >
        {isListening ? (
          <MicOff className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        ) : (
          <Mic className={compact ? 'h-3.5 w-3.5' : 'h-4 w-4'} />
        )}
      </button>
    </div>
  );
}

/**
 * Floating crystal-clear voice banner shown whenever the microphone is listening
 * or reports a speech/permission notice anywhere in the app.
 */
export function GlobalVoiceBanner() {
  const [state, setState] = useState({ activeId: null, status: 'idle', transcript: '', interimTranscript: '', lang: 'en-IN', label: '', error: '' });

  useEffect(() => {
    let errorTimer = null;
    const unsub = subscribeVoiceState((next) => {
      setState(next);
      if (errorTimer) clearTimeout(errorTimer);
      if (next.status === 'error') {
        errorTimer = setTimeout(() => {
          stopVoiceDictation();
        }, 4000);
      }
    });
    return () => {
      unsub();
      if (errorTimer) clearTimeout(errorTimer);
    };
  }, []);

  if (state.status === 'idle') return null;

  if (state.status === 'error') {
    return (
      <div className="fixed bottom-16 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-2xl border border-rose-200 bg-rose-950 px-4 py-2.5 text-xs font-bold text-white shadow-2xl lg:bottom-5">
        <MicOff className="h-4 w-4 shrink-0 text-rose-300" />
        <span>{state.error}</span>
      </div>
    );
  }

  return (
    <div className="fixed top-14 left-1/2 z-[70] flex max-w-[92vw] -translate-x-1/2 items-center gap-3 rounded-2xl border border-rose-300 bg-slate-950/95 px-4 py-2.5 text-white shadow-2xl backdrop-blur-xs">
      <span className="flex h-7 w-7 shrink-0 animate-pulse items-center justify-center rounded-full bg-rose-600">
        <Mic className="h-4 w-4 text-white" />
      </span>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
          <span>Listening ({state.lang === 'te-IN' ? 'తెలుగు' : 'EN'})</span>
          {state.label && <span className="truncate text-slate-300">• {state.label}</span>}
        </div>
        <p className="truncate text-xs font-bold text-white">
          {state.interimTranscript || state.transcript || 'Speak clearly now...'}
        </p>
      </div>
      <button
        type="button"
        onClick={stopVoiceDictation}
        className="flex shrink-0 items-center gap-1 rounded-xl bg-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/25"
      >
        <Square className="h-3 w-3 fill-current" />
        Stop
      </button>
    </div>
  );
}

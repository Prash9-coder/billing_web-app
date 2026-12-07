const ONES = {
  zero: 0,
  oh: 0,
  o: 0,
  one: 1,
  two: 2,
  to: 2,
  too: 2,
  three: 3,
  four: 4,
  for: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  ate: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19
};

const TENS = {
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90
};

const SCALE = {
  hundred: 100,
  thousand: 1000,
  lakh: 100000,
  lac: 100000
};

function roundCleanNumber(val) {
  return Math.round((val + Number.EPSILON) * 1000) / 1000;
}

function parseWordInteger(tokens) {
  if (tokens.length === 0) return null;

  // Handle common Indian shorthand like "two fifty" -> 250, "fifteen fifty" -> 1550
  if (
    tokens.length === 2 &&
    ONES[tokens[0]] !== undefined &&
    ONES[tokens[0]] >= 1 &&
    ONES[tokens[0]] <= 19 &&
    TENS[tokens[1]] !== undefined
  ) {
    return ONES[tokens[0]] * 100 + TENS[tokens[1]];
  }
  if (
    tokens.length === 3 &&
    ONES[tokens[0]] !== undefined &&
    ONES[tokens[0]] >= 1 &&
    ONES[tokens[0]] <= 19 &&
    TENS[tokens[1]] !== undefined &&
    ONES[tokens[2]] !== undefined &&
    ONES[tokens[2]] < 10
  ) {
    return ONES[tokens[0]] * 100 + TENS[tokens[1]] + ONES[tokens[2]];
  }

  let total = 0;
  let current = 0;
  let matched = false;

  for (const tok of tokens) {
    if (ONES[tok] !== undefined) {
      current += ONES[tok];
      matched = true;
    } else if (TENS[tok] !== undefined) {
      current += TENS[tok];
      matched = true;
    } else if (SCALE[tok] === 100) {
      current = (current === 0 ? 1 : current) * 100;
      matched = true;
    } else if (SCALE[tok] >= 1000) {
      total += (current === 0 ? 1 : current) * SCALE[tok];
      current = 0;
      matched = true;
    } else if (/^\d+$/.test(tok)) {
      current += Number(tok);
      matched = true;
    }
  }

  if (!matched) return null;
  return total + current;
}

/**
 * Parse spoken English/Indian number phrases into numeric strings.
 * Examples: "twenty five rupees" -> "25", "two fifty" -> "250",
 * "one point five" -> "1.5", "half" -> "0.5", "₹195" -> "195".
 */
export function parseSpokenNumber(raw) {
  if (raw == null) return '';
  const cleaned = String(raw)
    .toLowerCase()
    .replace(/₹|rs\.?|rupees?|inr|only|price|cost|qty|quantity|amount/g, ' ')
    .replace(/,/g, '')
    .replace(/\band\s+a\s+half\b/g, ' point five')
    .replace(/\band\s+half\b/g, ' point five')
    .replace(/\bhalf\b/g, ' 0 point 5 ')
    .replace(/\bquarter\b/g, ' 0 point 25 ')
    .replace(/\bdot\b/g, ' point ')
    .trim();

  if (!cleaned) return '';

  const directMatch = cleaned.match(/^-?\d+(?:\.\d+)?$/);
  if (directMatch) {
    return directMatch[0];
  }

  // Handle inline numeric tokens with decimal e.g. "120 rupees" -> "120"
  const simpleNumMatch = cleaned.match(/\d+(?:\.\d+)?/);
  const hasWordNumbers = cleaned
    .split(/\s+/)
    .some(
      (t) =>
        ONES[t] !== undefined ||
        TENS[t] !== undefined ||
        SCALE[t] !== undefined ||
        t === 'point'
    );

  if (simpleNumMatch && !hasWordNumbers) {
    return simpleNumMatch[0];
  }

  const parts = cleaned.split(/\bpoint\b/);
  const intTokens = parts[0].split(/\s+/).filter(Boolean);
  const intVal = intTokens.length > 0 ? parseWordInteger(intTokens) : 0;
  if (intVal === null && parts.length === 1) {
    return simpleNumMatch ? simpleNumMatch[0] : '';
  }

  if (parts.length > 1) {
    const fracTokens = parts[1].split(/\s+/).filter(Boolean);
    const fracDigits = fracTokens
      .map((t) => {
        if (/^\d+$/.test(t)) return t;
        if (ONES[t] !== undefined && ONES[t] < 10) return String(ONES[t]);
        const wordNum = parseWordInteger([t]);
        return wordNum !== null ? String(wordNum) : '';
      })
      .join('');
    if (fracDigits) {
      const combined = Number(`${intVal ?? 0}.${fracDigits}`);
      return Number.isFinite(combined) ? String(roundCleanNumber(combined)) : '';
    }
  }

  return intVal !== null ? String(roundCleanNumber(intVal)) : '';
}

export function parseSpokenDigits(raw) {
  if (raw == null) return '';
  const tokens = String(raw)
    .toLowerCase()
    .replace(/[-_,]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  let out = '';
  for (const tok of tokens) {
    if (/^\d+$/.test(tok)) {
      out += tok;
    } else if (ONES[tok] !== undefined && ONES[tok] >= 0 && ONES[tok] <= 9) {
      out += String(ONES[tok]);
    } else if (/^\+?\d+$/.test(tok)) {
      out += tok.replace(/\D/g, '');
    } else {
      const digitsOnly = tok.replace(/\D/g, '');
      if (digitsOnly) out += digitsOnly;
    }
  }
  return out;
}

const LOWERCASE_UNITS = new Set(['kg', 'g', 'mg', 'ml', 'l', 'pcs', 'pkt', 'pack', 'ltr']);

function smartCapitalize(text) {
  if (!text) return '';
  if (text !== text.toLowerCase()) return text;
  return text.replace(/\b([a-z])([a-z]*)/g, (full, first, rest) => {
    if (LOWERCASE_UNITS.has(full)) return full;
    return first.toUpperCase() + rest;
  });
}

/**
 * Format speech transcript cleanly according to field type.
 */
export function normalizeSpokenForField(raw, kind = 'text', currentValue = '') {
  const collapsed = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';

  if (kind === 'number') {
    return parseSpokenNumber(collapsed);
  }
  if (kind === 'digits') {
    return parseSpokenDigits(collapsed);
  }
  if (kind === 'upi') {
    return collapsed
      .toLowerCase()
      .replace(/\s+at\s+the\s+rate\s+/g, '@')
      .replace(/\s+at\s+/g, '@')
      .replace(/\s+dot\s+/g, '.')
      .replace(/\s+/g, '');
  }
  if (kind === 'url') {
    return collapsed
      .toLowerCase()
      .replace(/\s+colon\s+slash\s+slash\s+/g, '://')
      .replace(/\s+dot\s+/g, '.')
      .replace(/\s+slash\s+/g, '/')
      .replace(/\s+/g, '');
  }
  if (kind === 'aliases') {
    const cleaned = collapsed
      .toLowerCase()
      .replace(/\s*\bcomma\b\s*/g, ', ')
      .replace(/,\s*,+/g, ', ')
      .replace(/^,\s*|,\s*$/g, '')
      .trim();
    if (!cleaned) return '';
    const existing = String(currentValue || '').trim();
    if (!existing) return cleaned;
    const existingSet = new Set(
      existing
        .split(',')
        .map((x) => x.trim().toLowerCase())
        .filter(Boolean)
    );
    const additions = cleaned
      .split(',')
      .map((x) => x.trim())
      .filter((x) => x && !existingSet.has(x.toLowerCase()));
    if (additions.length === 0) return existing;
    return `${existing.replace(/,\s*$/, '')}, ${additions.join(', ')}`;
  }
  if (kind === 'telugu' || kind === 'search') {
    return collapsed;
  }
  if (kind === 'title') {
    return smartCapitalize(collapsed);
  }
  return smartCapitalize(collapsed);
}

export function isVoiceSupported() {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition)
  );
}

let activeSession = null;
let voiceState = {
  activeId: null,
  status: 'idle', // 'idle' | 'listening' | 'error'
  transcript: '',
  interimTranscript: '',
  lang: 'en-IN',
  label: '',
  error: ''
};
const listeners = new Set();

function emitVoiceState(patch) {
  voiceState = { ...voiceState, ...patch };
  listeners.forEach((fn) => {
    try {
      fn(voiceState);
    } catch {
      // ignore subscriber errors
    }
  });
}

export function getVoiceState() {
  return voiceState;
}

export function subscribeVoiceState(listener) {
  listeners.add(listener);
  listener(voiceState);
  return () => {
    listeners.delete(listener);
  };
}

export function stopVoiceDictation() {
  if (activeSession) {
    const sess = activeSession;
    activeSession = null;
    try {
      sess.recognition.stop();
    } catch {
      // ignore stop errors
    }
  }
  emitVoiceState({
    activeId: null,
    status: 'idle',
    interimTranscript: ''
  });
}

/**
 * Start fast real-time speech recognition (`interimResults: true`).
 * Automatically aborts any previous active mic session so switching between fields is instant.
 */
export function startVoiceDictation({
  id,
  lang = 'en-IN',
  label = '',
  onInterim,
  onFinal,
  onError
}) {
  if (typeof window === 'undefined') return false;
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    const msg = 'Voice input requires Chrome / Edge / Android Chrome.';
    emitVoiceState({
      activeId: null,
      status: 'error',
      error: msg,
      label
    });
    onError?.(msg);
    return false;
  }

  // Clicking same active mic toggles off
  if (activeSession && activeSession.id === id) {
    stopVoiceDictation();
    return false;
  }

  // Abort any prior active recognition cleanly before starting new field
  if (activeSession) {
    const prev = activeSession;
    prev.abortedByReplacement = true;
    activeSession = null;
    try {
      prev.recognition.abort();
    } catch {
      // ignore
    }
  }

  try {
    const rec = new SpeechRec();
    rec.lang = lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    const session = {
      id,
      lang,
      label,
      recognition: rec,
      latestText: '',
      committed: false,
      abortedByReplacement: false
    };
    activeSession = session;

    emitVoiceState({
      activeId: id,
      status: 'listening',
      transcript: '',
      interimTranscript: '',
      lang,
      label,
      error: ''
    });

    rec.onresult = (event) => {
      if (session.abortedByReplacement) return;
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const txt = res?.[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += txt;
        } else {
          interim += txt;
        }
      }

      const fullCurrent = (finalChunk || interim).trim();
      if (fullCurrent) {
        session.latestText = fullCurrent;
      }

      if (finalChunk.trim()) {
        session.committed = true;
        emitVoiceState({
          transcript: finalChunk.trim(),
          interimTranscript: ''
        });
        onFinal?.(finalChunk.trim());
      } else if (interim.trim()) {
        emitVoiceState({
          interimTranscript: interim.trim(),
          transcript: interim.trim()
        });
        onInterim?.(interim.trim());
      }
    };

    rec.onerror = (event) => {
      if (session.abortedByReplacement) return;
      const errCode = event?.error || 'unknown';
      if (activeSession === session) {
        activeSession = null;
      }
      if (errCode === 'aborted') {
        emitVoiceState({ activeId: null, status: 'idle', interimTranscript: '' });
        return;
      }
      const friendly =
        errCode === 'not-allowed' || errCode === 'service-not-allowed'
          ? 'Microphone permission blocked. Allow mic access in browser.'
          : errCode === 'no-speech'
            ? 'No speech heard. Tap mic and speak clearly.'
            : errCode === 'network'
              ? 'Voice recognition needs internet connection in Chrome.'
              : `Voice error: ${errCode}`;
      emitVoiceState({
        activeId: null,
        status: 'error',
        error: friendly,
        interimTranscript: ''
      });
      onError?.(friendly);
    };

    rec.onend = () => {
      if (session.abortedByReplacement) return;
      if (!session.committed && session.latestText) {
        session.committed = true;
        onFinal?.(session.latestText);
      }
      if (activeSession === session) {
        activeSession = null;
      }
      emitVoiceState({
        activeId: null,
        status: 'idle',
        interimTranscript: ''
      });
    };

    rec.start();
    return true;
  } catch (err) {
    activeSession = null;
    const msg = err?.message || 'Could not start microphone.';
    emitVoiceState({
      activeId: null,
      status: 'error',
      error: msg,
      interimTranscript: ''
    });
    onError?.(msg);
    return false;
  }
}

/**
 * Programmatically update an input element so React's controlled onChange sees it cleanly.
 */
export function setNativeInputValue(inputEl, value) {
  if (!inputEl) return;
  const proto =
    inputEl instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor && descriptor.set) {
    descriptor.set.call(inputEl, value);
  } else {
    inputEl.value = value;
  }
  inputEl.dispatchEvent(new Event('input', { bubbles: true }));
}

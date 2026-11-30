export interface WakeLockLikeSentinel {
  released?: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
}

export interface WakeLockNavigatorLike {
  wakeLock?: {
    request(type: 'screen'): Promise<WakeLockLikeSentinel>;
  };
}

export interface WakeLockDocumentLike {
  visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

export interface WakeLockController {
  activate(): Promise<boolean>;
  onUserGesture(): Promise<boolean>;
  release(): Promise<void>;
  isActive(): boolean;
  needsRearm(): boolean;
}

/**
 * Manages Screen Wake Lock defensively for mobile Safari/Chrome PWAs:
 * - Requests only from user gestures or when visible
 * - Catches NotAllowedError on visibilitychange and re-arms on the next user tap
 */
export function createWakeLockController(
  nav: WakeLockNavigatorLike = typeof navigator !== 'undefined' ? (navigator as WakeLockNavigatorLike) : {},
  doc: WakeLockDocumentLike | undefined = typeof document !== 'undefined' ? document : undefined,
): WakeLockController {
  let sentinel: WakeLockLikeSentinel | null = null;
  let desiredActive = false;
  let pendingGestureRearm = false;
  let listenerAttached = false;

  async function requestLock(): Promise<boolean> {
    if (!nav.wakeLock || (doc && doc.visibilityState !== 'visible')) {
      return false;
    }
    if (sentinel && !sentinel.released) {
      return true;
    }
    try {
      const acquired = await nav.wakeLock.request('screen');
      sentinel = acquired;
      pendingGestureRearm = false;
      acquired.addEventListener?.('release', () => {
        if (sentinel === acquired) {
          sentinel = null;
        }
      });
      return true;
    } catch {
      sentinel = null;
      pendingGestureRearm = true;
      return false;
    }
  }

  function handleVisibilityChange(): void {
    if (!desiredActive || !doc) return;
    if (doc.visibilityState === 'visible') {
      void requestLock();
    }
  }

  async function activate(): Promise<boolean> {
    desiredActive = true;
    if (doc && !listenerAttached) {
      doc.addEventListener('visibilitychange', handleVisibilityChange);
      listenerAttached = true;
    }
    return requestLock();
  }

  async function onUserGesture(): Promise<boolean> {
    if (!desiredActive) {
      return activate();
    }
    if (pendingGestureRearm || !sentinel || sentinel.released) {
      return requestLock();
    }
    return true;
  }

  async function release(): Promise<void> {
    desiredActive = false;
    pendingGestureRearm = false;
    if (doc && listenerAttached) {
      doc.removeEventListener('visibilitychange', handleVisibilityChange);
      listenerAttached = false;
    }
    if (sentinel) {
      const current = sentinel;
      sentinel = null;
      try {
        await current.release();
      } catch {
        // Ignore release errors on already-released sentinels.
      }
    }
  }

  return {
    activate,
    onUserGesture,
    release,
    isActive: () => Boolean(sentinel && !sentinel.released),
    needsRearm: () => pendingGestureRearm,
  };
}

/** Best-effort haptic + optional synthesized chime on win alert (zero external audio assets). */
export function triggerPrizeFeedback(soundEnabled: boolean): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([120, 60, 140]);
    }
  } catch {
    // Ignore unsupported vibration errors.
  }

  if (!soundEnabled || typeof window === 'undefined') return;

  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.09);
      gain.gain.setValueAtTime(0.001, now + idx * 0.09);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.09 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.09);
      osc.stop(now + idx * 0.09 + 0.36);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Ignore autoplay/AudioContext restrictions.
  }
}

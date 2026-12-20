import React, { useEffect, useState } from 'react';
import { Download, Smartphone, Volume2, X } from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  canTriggerInstallPrompt,
  isIosSafari,
  isRunningStandalone,
  promptPwaInstall,
  subscribePwaPrompt,
} from '../services/pwaService';

export const PwaInstallBanner: React.FC = () => {
  const { audioContextState, unlockAudioEngine, activeTrack, isPlaying } = useStudio();
  const [canInstall, setCanInstall] = useState(() => canTriggerInstallPrompt());
  const [dismissed, setDismissed] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);

  useEffect(() => {
    return subscribePwaPrompt(() => {
      setCanInstall(canTriggerInstallPrompt());
    });
  }, []);

  const iosPromptVisible = !isRunningStandalone() && isIosSafari() && !dismissed;

  return (
    <div className="space-y-2">
      {/* Mobile Browser Autoplay / Audio Interruption Recovery Bar */}
      {activeTrack && audioContextState === 'suspended' && (
        <button
          type="button"
          onClick={() => unlockAudioEngine()}
          className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-rose-600/80 to-purple-600/80 border border-rose-400/50 text-xs font-bold text-white flex items-center justify-center gap-2 shadow-lg animate-pulse"
        >
          <Volume2 className="w-4 h-4" />
          <span>
            {isPlaying
              ? 'Audio Interrupted by Device — Tap to Resume Sound'
              : 'Tap to Activate Mobile Audio Engine'}
          </span>
        </button>
      )}

      {/* Android / Chrome Installable PWA Banner */}
      {canInstall && !dismissed && !isRunningStandalone() && (
        <div className="glass-panel rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 border-cyan-400/30">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
              <Download className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-white truncate">Install MOHIT DJ STUDIO App</p>
              <p className="text-[11px] text-slate-400 truncate">Full-screen offline DJ console</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => promptPwaInstall()}
              className="px-3 py-1.5 rounded-xl bg-cyan-500 text-slate-950 text-xs font-extrabold"
            >
              Install
            </button>
            <button
              type="button"
              onClick={() => setDismissed(true)}
              aria-label="Dismiss install banner"
              className="p-1.5 text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* iOS Safari Add to Home Screen Tip */}
      {iosPromptVisible && !canInstall && (
        <div className="glass-panel rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 border-purple-400/30">
          <div className="flex items-center gap-2 text-xs text-slate-200">
            <Smartphone className="w-4 h-4 text-purple-300 shrink-0" />
            <span>Install on iPhone: tap Share then &quot;Add to Home Screen&quot;</span>
          </div>
          <button
            type="button"
            onClick={() => setShowIosGuide((s) => !s)}
            className="text-xs font-bold text-cyan-300 shrink-0"
          >
            {showIosGuide ? 'Hide' : 'How'}
          </button>
        </div>
      )}

      {showIosGuide && (
        <div className="glass-panel rounded-xl p-3 text-xs text-slate-300 space-y-1">
          <p className="font-bold text-white">Add MOHIT DJ STUDIO to iPhone Home Screen:</p>
          <p>1. Tap the Safari Share icon (square with arrow pointing up).</p>
          <p>2. Scroll down and tap &quot;Add to Home Screen&quot;.</p>
          <p>3. Launch from your Home Screen for standalone DJ Studio mode.</p>
        </div>
      )}
    </div>
  );
};

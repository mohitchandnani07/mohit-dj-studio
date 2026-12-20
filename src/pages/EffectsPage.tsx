import React, { useState } from 'react';
import {
  Activity,
  Check,
  Flame,
  RotateCcw,
  Save,
  Sparkles,
  Volume2,
  Wand2,
  Zap,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import {
  AUTO_DJ_MODE_META,
  BUILT_IN_EQ_PRESETS,
  createDefaultBassEffects,
  createDefaultDjEffects,
  createDefaultEqState,
} from '../data/presets';
import { masterAudioEngine } from '../services/audioEngine';
import {
  EQ_FREQUENCIES,
  type AutoDjModeId,
  type BassEffectKey,
  type DjEffectKey,
  type EffectsSubTab,
} from '../types/audio';

const BASS_CARDS: Array<{ key: BassEffectKey; name: string; desc: string; color: string }> = [
  { key: 'deepBass', name: 'Deep Bass', desc: 'Rich 55Hz sub-shelf warmth', color: '#ff2e63' },
  { key: 'heavyBass', name: 'Heavy Bass', desc: 'Aggressive 85Hz chest pressure + drive', color: '#ec4899' },
  { key: 'ultraBass', name: 'Ultra Bass', desc: 'Octave-down subharmonic synthesizer', color: '#a855f7' },
  { key: 'subwooferBass', name: 'Subwoofer Bass', desc: 'Focused 42Hz sub rumble + punch', color: '#f43f5e' },
  { key: 'punchyBass', name: 'Punchy Bass', desc: 'Tight 112Hz kick transient slam', color: '#00d4ff' },
  { key: 'clubBass', name: 'Club Bass', desc: 'PA dancefloor contour & peak limiter', color: '#c084fc' },
  { key: 'cinematicBass', name: 'Cinematic Bass', desc: 'Wide movie-theater low-end bloom', color: '#6366f1' },
  { key: 'bass3d', name: '3D Bass', desc: 'Psychoacoustic spatial Haas widening', color: '#22d3ee' },
];

const DJ_FX_CARDS: Array<{
  key: DjEffectKey;
  name: string;
  desc: string;
  paramLabel?: string;
  paramMin?: number;
  paramMax?: number;
  paramUnit?: string;
}> = [
  { key: 'echo', name: 'Echo', desc: 'Warm dark tape feedback echo', paramLabel: 'Time', paramMin: 120, paramMax: 900, paramUnit: 'ms' },
  { key: 'reverb', name: 'Reverb', desc: 'Algorithmic stereo club hall tail', paramLabel: 'Decay', paramMin: 1, paramMax: 4.5, paramUnit: 's' },
  { key: 'delay', name: 'Delay', desc: 'Crisp rhythmic DJ delay throws', paramLabel: 'Time', paramMin: 80, paramMax: 750, paramUnit: 'ms' },
  { key: 'flanger', name: 'Flanger', desc: 'Jet-sweep modulated comb filter', paramLabel: 'Rate', paramMin: 0.1, paramMax: 2.0, paramUnit: 'Hz' },
  { key: 'chorus', name: 'Chorus', desc: 'Lush dual-detuned stereo thickening' },
  { key: 'distortion', name: 'Distortion', desc: 'Warm analog saturation & drive', paramLabel: 'Drive', paramMin: 10, paramMax: 100, paramUnit: '%' },
  { key: 'filter', name: 'DJ Sweep Filter', desc: 'Resonant Low-Pass / High-Pass sweep', paramLabel: 'LPF ↔ HPF', paramMin: -100, paramMax: 100, paramUnit: '' },
  { key: 'djScratch', name: 'DJ Scratch', desc: 'Turntable vinyl scratch modulation' },
  { key: 'reverseAudio', name: 'Reverse Audio', desc: 'Real-time buffer reversal playback' },
  { key: 'stereoWidening', name: 'Stereo Widening', desc: 'AudioWorklet Mid/Side field expansion' },
  { key: 'beatDrop', name: 'Beat Drop', desc: 'Sub impact boost + tension drop trigger' },
  { key: 'slowMotion', name: 'Slow Motion', desc: 'Slowed-down DJ speed remix', paramLabel: 'Speed', paramMin: 55, paramMax: 96, paramUnit: '%' },
  { key: 'pitchShift', name: 'Pitch Shift', desc: 'Semitone key shift via Tone.js', paramLabel: 'Semitones', paramMin: -12, paramMax: 12, paramUnit: 'st' },
];

export const EffectsPage: React.FC = () => {
  const {
    effectsSubTab,
    setEffectsSubTab,
    currentProject,
    customEqPresets,
    activeTrack,
    updateBassEffects,
    updateDjEffects,
    updateEq,
    saveNewCustomEqPreset,
    deleteCustomEqPresetById,
    autoDjPreview,
    autoDjAbBypass,
    setAutoDjAbBypass,
    previewAutoDjMode,
    applyAutoDjRecommendation,
    cancelAutoDjPreview,
  } = useStudio();

  const [eqPresetName, setEqPresetName] = useState('');

  const subTabs: Array<{ id: EffectsSubTab; label: string }> = [
    { id: 'bass', label: 'Bass (8)' },
    { id: 'djfx', label: 'DJ FX (13)' },
    { id: 'eq', label: '10-Band EQ' },
    { id: 'autodj', label: 'Auto DJ' },
  ];

  const allEqPresets = [...customEqPresets, ...BUILT_IN_EQ_PRESETS];
  const activeBassCount = Object.values(currentProject.bassEffects).filter((v) => v.enabled).length;
  const activeDjCount = Object.values(currentProject.djEffects).filter((v) => v.enabled).length;

  return (
    <div className="space-y-4 pb-36">
      <div className="flex items-center justify-between pt-1">
        <div>
          <h1 className="text-xl font-black text-white">Real-Time DSP &amp; Bass Studio</h1>
          <p className="text-xs text-slate-400">
            Stack multiple Bass modes, DJ Effects &amp; 10-Band EQ simultaneously
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-xl bg-purple-500/20 border border-purple-400/35 text-[11px] font-mono text-cyan-300">
          {activeBassCount + activeDjCount} Active
        </span>
      </div>

      <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-black/50 border border-white/10">
        {subTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setEffectsSubTab(t.id)}
            className={`py-2 px-1 rounded-xl text-[11px] sm:text-xs font-bold transition ${
              effectsSubTab === t.id
                ? 'bg-gradient-to-r from-rose-500 via-purple-600 to-cyan-500 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* ==================== 1. BASS BOOSTER SUITE (8) ==================== */}
      {effectsSubTab === 'bass' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-300 flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-rose-400" />
              Combine any Bass engines with AudioWorklet subharmonic limiter protection.
            </p>
            <button
              type="button"
              onClick={() => updateBassEffects(() => createDefaultBassEffects())}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 text-xs font-bold text-slate-300 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {BASS_CARDS.map((card) => {
              const state = currentProject.bassEffects[card.key];
              return (
                <div
                  key={card.key}
                  className={`glass-card rounded-2xl p-3.5 space-y-3 transition ${
                    state.enabled ? 'border-rose-400/60 shadow-[0_0_20px_rgba(255,46,99,0.2)]' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-white">{card.name}</h3>
                      <p className="text-[11px] text-slate-400">{card.desc}</p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={state.enabled}
                      onClick={() =>
                        updateBassEffects((prev) => ({
                          ...prev,
                          [card.key]: { ...prev[card.key], enabled: !prev[card.key].enabled },
                        }))
                      }
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                        state.enabled
                          ? 'bg-gradient-to-r from-rose-500 to-purple-600 text-white'
                          : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {state.enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] text-slate-400 font-semibold w-14">Intensity</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={state.intensity}
                      onChange={(e) =>
                        updateBassEffects((prev) => ({
                          ...prev,
                          [card.key]: {
                            enabled: true,
                            intensity: Number(e.target.value),
                          },
                        }))
                      }
                      className="dj-slider flex-1"
                      aria-label={`${card.name} intensity`}
                    />
                    <span className="text-xs font-mono text-cyan-300 w-10 text-right">
                      {state.intensity}%
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 2. 13 DJ EFFECTS RACK ==================== */}
      {effectsSubTab === 'djfx' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-slate-300">
              Enable and adjust intensity of multiple live DJ FX simultaneously.
            </p>
            <button
              type="button"
              onClick={() => updateDjEffects(() => createDefaultDjEffects())}
              className="px-2.5 py-1.5 rounded-xl bg-white/5 text-xs font-bold text-slate-300 flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset All
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {DJ_FX_CARDS.map((fx) => {
              const state = currentProject.djEffects[fx.key];
              return (
                <div
                  key={fx.key}
                  className={`glass-card rounded-2xl p-3.5 space-y-2.5 ${
                    state.enabled ? 'border-cyan-400/55' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold text-white">{fx.name}</h3>
                      <p className="text-[11px] text-slate-400">{fx.desc}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {fx.key === 'beatDrop' && (
                        <button
                          type="button"
                          onClick={() => masterAudioEngine.triggerBeatDrop()}
                          className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-[11px] font-extrabold text-white flex items-center gap-1"
                        >
                          <Zap className="w-3 h-3" />
                          Drop
                        </button>
                      )}
                      {fx.key === 'djScratch' && (
                        <button
                          type="button"
                          onClick={() => masterAudioEngine.triggerManualScratch(0.85)}
                          className="px-2.5 py-1.5 rounded-xl bg-purple-600 text-[11px] font-extrabold text-white"
                        >
                          Scratch
                        </button>
                      )}
                      <button
                        type="button"
                        role="switch"
                        aria-checked={state.enabled}
                        onClick={() =>
                          updateDjEffects((prev) => ({
                            ...prev,
                            [fx.key]: { ...prev[fx.key], enabled: !prev[fx.key].enabled },
                          }))
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${
                          state.enabled
                            ? 'bg-gradient-to-r from-purple-600 to-cyan-500 text-white'
                            : 'bg-white/10 text-slate-400'
                        }`}
                      >
                        {state.enabled ? 'ON' : 'OFF'}
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5">
                    <span className="text-[11px] text-slate-400 font-semibold w-14">Intensity</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={state.intensity}
                      onChange={(e) =>
                        updateDjEffects((prev) => ({
                          ...prev,
                          [fx.key]: {
                            ...prev[fx.key],
                            enabled: true,
                            intensity: Number(e.target.value),
                          },
                        }))
                      }
                      className="dj-slider flex-1"
                      aria-label={`${fx.name} intensity`}
                    />
                    <span className="text-xs font-mono text-cyan-300 w-10 text-right">
                      {state.intensity}%
                    </span>
                  </div>

                  {fx.paramLabel && (
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] text-purple-300 font-semibold w-14 truncate">
                        {fx.paramLabel}
                      </span>
                      <input
                        type="range"
                        min={fx.paramMin}
                        max={fx.paramMax}
                        step={fx.paramMin && fx.paramMin < 1 && fx.paramMax! <= 5 ? 0.1 : 1}
                        value={state.param ?? 0}
                        onChange={(e) =>
                          updateDjEffects((prev) => ({
                            ...prev,
                            [fx.key]: {
                              ...prev[fx.key],
                              enabled: true,
                              param: Number(e.target.value),
                            },
                          }))
                        }
                        className="dj-slider flex-1"
                      />
                      <span className="text-xs font-mono text-purple-300 w-12 text-right">
                        {state.param ?? 0}
                        {fx.paramUnit}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ==================== 3. 10-BAND ADVANCED EQUALIZER ==================== */}
      {effectsSubTab === 'eq' && (
        <div className="space-y-4">
          <div className="glass-card rounded-3xl p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-extrabold text-white">10-Band Graphic Equalizer</h2>
                <p className="text-xs text-slate-400">31Hz to 16kHz • -12dB to +12dB</p>
              </div>
              <button
                type="button"
                onClick={() => updateEq(() => createDefaultEqState())}
                className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-bold text-white flex items-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>

            {/* Presets Strip */}
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {allEqPresets.map((preset) => {
                const selected = currentProject.eq.presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updateEq((prev) => ({
                        ...prev,
                        bands: [...preset.bands],
                        bassMacro: preset.bassMacro,
                        midMacro: preset.midMacro,
                        trebleMacro: preset.trebleMacro,
                        presetId: preset.id,
                      }))
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 border transition ${
                      selected
                        ? 'bg-gradient-to-r from-rose-500 to-purple-600 border-white/30 text-white'
                        : 'bg-white/5 border-white/10 text-slate-300'
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}
            </div>

            {/* 10 Vertical-Style Band Sliders */}
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-1">
              {EQ_FREQUENCIES.map((freq, idx) => {
                const val = currentProject.eq.bands[idx] ?? 0;
                const label = freq >= 1000 ? `${freq / 1000}k` : `${freq}`;
                return (
                  <div
                    key={freq}
                    className="glass-panel rounded-2xl p-2 flex flex-col items-center gap-1.5"
                  >
                    <span className="text-[10px] font-mono text-cyan-300 font-bold">
                      {val > 0 ? `+${val}` : val}
                    </span>
                    <div className="h-28 flex items-center justify-center">
                      <input
                        type="range"
                        min={-12}
                        max={12}
                        step={0.5}
                        value={val}
                        aria-label={`${label}Hz EQ band`}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          updateEq((prev) => {
                            const nextBands = [...prev.bands];
                            nextBands[idx] = nextVal;
                            return { ...prev, bands: nextBands, presetId: 'custom' };
                          });
                        }}
                        className="dj-slider w-24 -rotate-90"
                      />
                    </div>
                    <span className="text-[10px] font-bold text-slate-300">{label}Hz</span>
                  </div>
                );
              })}
            </div>

            {/* Bass / Mid / Treble Macros + Master Volume + L/R Balance */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10 text-xs">
              <label className="flex items-center gap-2">
                <span className="w-16 font-bold text-rose-300">Bass</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={currentProject.eq.bassMacro}
                  onChange={(e) =>
                    updateEq((prev) => ({ ...prev, bassMacro: Number(e.target.value) }))
                  }
                  className="dj-slider flex-1"
                />
                <span className="w-12 text-right font-mono text-white">
                  {currentProject.eq.bassMacro > 0
                    ? `+${currentProject.eq.bassMacro}`
                    : currentProject.eq.bassMacro}
                  dB
                </span>
              </label>

              <label className="flex items-center gap-2">
                <span className="w-16 font-bold text-purple-300">Mid</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={currentProject.eq.midMacro}
                  onChange={(e) =>
                    updateEq((prev) => ({ ...prev, midMacro: Number(e.target.value) }))
                  }
                  className="dj-slider flex-1"
                />
                <span className="w-12 text-right font-mono text-white">
                  {currentProject.eq.midMacro > 0
                    ? `+${currentProject.eq.midMacro}`
                    : currentProject.eq.midMacro}
                  dB
                </span>
              </label>

              <label className="flex items-center gap-2">
                <span className="w-16 font-bold text-cyan-300">Treble</span>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={currentProject.eq.trebleMacro}
                  onChange={(e) =>
                    updateEq((prev) => ({ ...prev, trebleMacro: Number(e.target.value) }))
                  }
                  className="dj-slider flex-1"
                />
                <span className="w-12 text-right font-mono text-white">
                  {currentProject.eq.trebleMacro > 0
                    ? `+${currentProject.eq.trebleMacro}`
                    : currentProject.eq.trebleMacro}
                  dB
                </span>
              </label>

              <label className="flex items-center gap-2">
                <span className="w-16 font-bold text-slate-200 flex items-center gap-1">
                  <Volume2 className="w-3.5 h-3.5" />
                  Master
                </span>
                <input
                  type="range"
                  min={0}
                  max={150}
                  value={currentProject.eq.masterVolume}
                  onChange={(e) =>
                    updateEq((prev) => ({ ...prev, masterVolume: Number(e.target.value) }))
                  }
                  className="dj-slider flex-1"
                />
                <span className="w-12 text-right font-mono text-cyan-300">
                  {currentProject.eq.masterVolume}%
                </span>
              </label>

              <label className="sm:col-span-2 flex items-center gap-2">
                <span className="w-16 font-bold text-slate-300">L / R Bal</span>
                <input
                  type="range"
                  min={-100}
                  max={100}
                  value={Math.round(currentProject.eq.balance * 100)}
                  onChange={(e) =>
                    updateEq((prev) => ({ ...prev, balance: Number(e.target.value) / 100 }))
                  }
                  className="dj-slider flex-1"
                />
                <span className="w-12 text-right font-mono text-purple-300">
                  {currentProject.eq.balance === 0
                    ? 'Center'
                    : currentProject.eq.balance < 0
                      ? `${Math.round(Math.abs(currentProject.eq.balance) * 100)}L`
                      : `${Math.round(currentProject.eq.balance * 100)}R`}
                </span>
              </label>
            </div>

            {/* Save Custom EQ Preset */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!eqPresetName.trim()) return;
                await saveNewCustomEqPreset(eqPresetName);
                setEqPresetName('');
              }}
              className="flex gap-2 pt-2 border-t border-white/10"
            >
              <input
                type="text"
                value={eqPresetName}
                onChange={(e) => setEqPresetName(e.target.value)}
                placeholder="Save current EQ curve as custom preset..."
                className="flex-1 px-3 py-2 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-purple-600 text-xs font-bold text-white flex items-center gap-1"
              >
                <Save className="w-3.5 h-3.5" />
                Save
              </button>
            </form>

            {customEqPresets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {customEqPresets.map((cp) => (
                  <span
                    key={cp.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] text-slate-300"
                  >
                    {cp.name}
                    <button
                      type="button"
                      onClick={() => deleteCustomEqPresetById(cp.id)}
                      className="text-rose-400 font-bold"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== 4. AUTOMATIC DJ MODE ==================== */}
      {effectsSubTab === 'autodj' && (
        <div className="space-y-4">
          <div className="glass-panel rounded-2xl p-3.5 flex items-start gap-2.5">
            <Activity className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
            <div className="text-xs text-slate-300">
              <p className="font-bold text-white">
                DSP Spectral Analysis &amp; Adaptive Auto-DJ Engine
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Analyzes real BPM, peak headroom, crest factor, and 4-band FFT energy on{' '}
                <span className="text-cyan-300 font-semibold">
                  {activeTrack?.title || 'your imported track'}
                </span>{' '}
                to compute tailored EQ &amp; Bass settings. Preview A/B before applying.
              </p>
            </div>
          </div>

          {autoDjPreview && (
            <div className="glass-card rounded-3xl p-4 space-y-3 border-cyan-400/60 neon-glow-blue">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                    LIVE PREVIEW ACTIVE
                  </span>
                  <h3 className="text-base font-black text-white">{autoDjPreview.modeName}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setAutoDjAbBypass(!autoDjAbBypass)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border ${
                    autoDjAbBypass
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                  }`}
                >
                  {autoDjAbBypass ? 'A/B: Original' : 'A/B: Auto-DJ Processed'}
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  { label: 'Sub', val: autoDjPreview.analysis.subEnergy },
                  { label: 'Bass', val: autoDjPreview.analysis.bassEnergy },
                  { label: 'Mid', val: autoDjPreview.analysis.midEnergy },
                  { label: 'High', val: autoDjPreview.analysis.highEnergy },
                ].map((b) => (
                  <div key={b.label} className="rounded-xl bg-black/45 p-2 border border-white/10">
                    <div className="text-[10px] text-slate-400">{b.label}</div>
                    <div className="text-xs font-mono font-bold text-white">
                      {Math.round(b.val * 100)}%
                    </div>
                  </div>
                ))}
              </div>

              <ul className="space-y-1 text-[11px] text-slate-300">
                {autoDjPreview.rationale.map((line, i) => (
                  <li key={i}>• {line}</li>
                ))}
              </ul>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={cancelAutoDjPreview}
                  className="px-4 py-2.5 rounded-xl bg-white/10 text-xs font-bold text-slate-200"
                >
                  Revert
                </button>
                <button
                  type="button"
                  onClick={applyAutoDjRecommendation}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  Apply Mode Permanently
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(Object.keys(AUTO_DJ_MODE_META) as AutoDjModeId[]).map((modeId) => {
              const meta = AUTO_DJ_MODE_META[modeId];
              const isApplied = currentProject.autoDjMode === modeId;
              const isPreviewing = autoDjPreview?.modeId === modeId;
              return (
                <div
                  key={modeId}
                  className={`glass-card rounded-2xl p-4 flex flex-col justify-between gap-3 ${
                    isPreviewing || isApplied ? 'border-purple-400/70' : ''
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-extrabold"
                        style={{ backgroundColor: `${meta.accent}28`, color: meta.accent }}
                      >
                        {meta.badge}
                      </span>
                      {isApplied && (
                        <span className="text-[10px] font-bold text-emerald-400">ACTIVE</span>
                      )}
                    </div>
                    <h3 className="text-sm font-extrabold text-white mt-2">{meta.name}</h3>
                    <p className="text-[11px] text-purple-200">{meta.subtitle}</p>
                    <p className="text-[11px] text-slate-400 mt-1">{meta.description}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => previewAutoDjMode(modeId)}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600/50 to-rose-500/40 border border-purple-400/40 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 hover:from-purple-600/75"
                  >
                    <Wand2 className="w-3.5 h-3.5 text-cyan-300" />
                    <Sparkles className="w-3.5 h-3.5" />
                    Analyze &amp; Preview
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

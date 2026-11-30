import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Flame,
  Gauge,
  Play,
  RotateCcw,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { SoundEngine } from './game/audio';
import { ControlInputs, HudSnapshot, SpeedRacerEngine } from './game/SpeedRacerEngine';
import { Speedometer } from './components/Speedometer';

const MUTE_STORAGE_KEY = 'speed_racer_muted_v1';

const INITIAL_HUD: HudSnapshot = {
  phase: 'start',
  speedKmh: 0,
  distance: 0,
  highScore: 0,
  nitro: 100,
  isNitroActive: false,
  topSpeedKmh: 0,
  nearMissCount: 0,
  isNewRecord: false,
  nearMissFlash: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SpeedRacerEngine | null>(null);
  const soundRef = useRef<SoundEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [contextLost, setContextLost] = useState(false);
  const [showNearMiss, setShowNearMiss] = useState(false);
  const [activeControls, setActiveControls] = useState<ControlInputs>({
    left: false,
    right: false,
    accelerate: false,
    brake: false,
    nitro: false,
  });

  const [isMuted, setIsMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MUTE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const controlsStateRef = useRef<ControlInputs>({
    left: false,
    right: false,
    accelerate: false,
    brake: false,
    nitro: false,
  });

  const updateControl = useCallback((key: keyof ControlInputs, pressed: boolean) => {
    if (controlsStateRef.current[key] === pressed) return;
    controlsStateRef.current = { ...controlsStateRef.current, [key]: pressed };
    setActiveControls(controlsStateRef.current);
    engineRef.current?.setInputs({ [key]: pressed });
  }, []);

  const clearAllControls = useCallback(() => {
    const reset: ControlInputs = {
      left: false,
      right: false,
      accelerate: false,
      brake: false,
      nitro: false,
    };
    controlsStateRef.current = reset;
    setActiveControls(reset);
    engineRef.current?.setInputs(reset);
  }, []);

  // Initialize Three.js engine & procedural audio once
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const sound = new SoundEngine(isMuted);
    soundRef.current = sound;

    const engine = new SpeedRacerEngine(
      container,
      sound,
      (snapshot) => {
        setHud(snapshot);
      },
      () => {
        setContextLost(true);
      },
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      sound.dispose();
      engineRef.current = null;
      soundRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Near-miss callout timer
  useEffect(() => {
    if (hud.nearMissFlash <= 0) return;
    setShowNearMiss(true);
    const id = window.setTimeout(() => setShowNearMiss(false), 950);
    return () => window.clearTimeout(id);
  }, [hud.nearMissFlash]);

  const handleStartOrRestart = useCallback(() => {
    clearAllControls();
    engineRef.current?.startGame();
  }, [clearAllControls]);

  const handleToggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMuted(next);
      try {
        localStorage.setItem(MUTE_STORAGE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);

  // Keyboard Controls (WASD / Arrow Keys / Space Nitro / Enter Start-Restart / M Mute)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        e.preventDefault();
        updateControl('left', true);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        e.preventDefault();
        updateControl('right', true);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        updateControl('accelerate', true);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        updateControl('brake', true);
      } else if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        e.preventDefault();
        updateControl('nitro', true);
      } else if (e.code === 'KeyM') {
        handleToggleMute();
      } else if (e.code === 'Enter' && hud.phase !== 'playing') {
        e.preventDefault();
        handleStartOrRestart();
      } else if (e.code === 'KeyR' && hud.phase === 'gameover') {
        e.preventDefault();
        handleStartOrRestart();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        updateControl('left', false);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        updateControl('right', false);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        updateControl('accelerate', false);
      } else if (e.code === 'ArrowDown' || e.code === 'KeyS') {
        updateControl('brake', false);
      } else if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        updateControl('nitro', false);
      }
    };

    const onBlur = () => clearAllControls();

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [clearAllControls, handleStartOrRestart, handleToggleMute, hud.phase, updateControl]);

  // Multi-touch pointer bindings for mobile & mouse controls
  const bindControlPointer = (key: keyof ControlInputs) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // ignore if pointer capture unsupported
      }
      updateControl(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      updateControl(key, false);
    },
    onPointerCancel: () => updateControl(key, false),
    onLostPointerCapture: () => updateControl(key, false),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0b0f19] select-none">
      {/* Isolated WebGL Viewport Container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="3D Highway Racing Viewport"
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0b0f19]/95 p-6">
          <div className="max-w-sm w-full rounded-2xl bg-[#131a2a] border border-white/15 p-6 text-center">
            <h2 className="font-display text-2xl font-bold text-white">Graphics Context Paused</h2>
            <p className="mt-2 text-sm text-slate-300">
              Your device paused WebGL rendering. Reload to resume racing.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold text-sm transition-colors cursor-pointer"
            >
              Reload Game
            </button>
          </div>
        </div>
      )}

      {/* === ACTIVE PLAYING HUD === */}
      {hud.phase === 'playing' && (
        <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-5">
          {/* Top Compact Bar */}
          <header className="flex items-start justify-between gap-3">
            {/* Score & Nitro Bar */}
            <div className="pointer-events-auto flex flex-col gap-1.5 bg-[#0b0f19]/85 border border-white/15 rounded-xl px-3.5 py-2.5 min-w-[170px] sm:min-w-[230px]">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <div className="text-[11px] font-medium text-slate-400">Distance</div>
                  <div className="font-mono-hud text-xl sm:text-2xl font-bold text-white leading-tight">
                    {hud.distance.toLocaleString()} m
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] font-medium text-slate-400">Best</div>
                  <div className="font-mono-hud text-sm sm:text-base font-semibold text-amber-400 leading-tight">
                    {hud.highScore.toLocaleString()} m
                  </div>
                </div>
              </div>

              {/* Nitro Fuel Gauge */}
              <div className="flex items-center gap-2 pt-0.5">
                <Flame
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hud.isNitroActive ? 'text-sky-400' : 'text-amber-400'
                  }`}
                />
                <div className="flex-1 h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-[width] duration-75 ${
                      hud.isNitroActive
                        ? 'bg-sky-400'
                        : hud.nitro > 25
                          ? 'bg-amber-400'
                          : 'bg-red-500'
                    }`}
                    style={{ width: `${hud.nitro}%` }}
                  />
                </div>
                <span className="font-mono-hud text-[11px] text-slate-300 w-8 text-right">
                  {hud.nitro}%
                </span>
              </div>
            </div>

            {/* Near-Miss Feedback */}
            <div className="flex-1 flex justify-center pt-1">
              {showNearMiss && (
                <div className="px-3.5 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-display font-bold text-xs sm:text-sm tracking-wide shadow-lg">
                  +50m Near Miss · Nitro Boosted
                </div>
              )}
            </div>

            {/* Top-Right Utility Controls (Mute & Restart) */}
            <div className="pointer-events-auto flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                title={isMuted ? 'Unmute Audio (M)' : 'Mute Audio (M)'}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-[#0b0f19]/85 border border-white/15 text-white hover:bg-[#1a2235] active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                {isMuted ? <VolumeX className="w-5 h-5 text-red-400" /> : <Volume2 className="w-5 h-5" />}
              </button>

              <button
                type="button"
                onClick={handleStartOrRestart}
                aria-label="Restart Game"
                title="Restart Race"
                className="min-w-[44px] min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-xl bg-[#0b0f19]/85 border border-white/15 text-white hover:bg-[#1a2235] active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <RotateCcw className="w-4 h-4" />
                <span className="hidden sm:inline text-xs font-semibold whitespace-nowrap">
                  Restart
                </span>
              </button>
            </div>
          </header>

          {/* Bottom Ergonomic Touch Controls + Speedometer */}
          <div className="flex items-end justify-between gap-2 pb-1 sm:pb-2">
            {/* Left Cluster: Left & Right Steering */}
            <div className="pointer-events-auto flex items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                data-active={activeControls.left}
                aria-label="Steer Left"
                {...bindControlPointer('left')}
                className={`race-control-btn w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 flex flex-col items-center justify-center cursor-pointer ${
                  activeControls.left
                    ? 'bg-amber-500 border-amber-300 text-slate-950 shadow-lg'
                    : 'bg-[#0b0f19]/85 border-white/20 text-white hover:border-white/40'
                }`}
              >
                <ChevronLeft className="w-8 h-8 sm:w-9 sm:h-9" />
                <span className="text-[10px] font-bold tracking-wide -mt-1">LEFT</span>
              </button>

              <button
                type="button"
                data-active={activeControls.right}
                aria-label="Steer Right"
                {...bindControlPointer('right')}
                className={`race-control-btn w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 flex flex-col items-center justify-center cursor-pointer ${
                  activeControls.right
                    ? 'bg-amber-500 border-amber-300 text-slate-950 shadow-lg'
                    : 'bg-[#0b0f19]/85 border-white/20 text-white hover:border-white/40'
                }`}
              >
                <ChevronRight className="w-8 h-8 sm:w-9 sm:h-9" />
                <span className="text-[10px] font-bold tracking-wide -mt-1">RIGHT</span>
              </button>
            </div>

            {/* Center Speedometer */}
            <div className="hidden xs:flex sm:flex items-center justify-center mb-1">
              <Speedometer
                speedKmh={hud.speedKmh}
                nitro={hud.nitro}
                isNitroActive={hud.isNitroActive}
              />
            </div>

            {/* Mobile narrow screen compact speedometer */}
            <div className="flex xs:hidden sm:hidden flex-col items-center justify-center px-3 py-1.5 rounded-xl bg-[#0b0f19]/88 border border-white/15">
              <span className="font-mono-hud text-xl font-bold text-white leading-none">
                {hud.speedKmh}
              </span>
              <span className="text-[10px] text-slate-300">km/h</span>
            </div>

            {/* Right Cluster: Nitro + Brake + Accelerate */}
            <div className="pointer-events-auto flex flex-col items-end gap-2">
              {/* Nitro Boost Trigger */}
              <button
                type="button"
                data-active={activeControls.nitro}
                disabled={hud.nitro < 2}
                aria-label="Nitro Boost"
                {...bindControlPointer('nitro')}
                className={`race-control-btn min-w-[116px] sm:min-w-[144px] h-11 sm:h-12 px-4 rounded-xl border-2 flex items-center justify-center gap-1.5 font-display font-bold text-xs sm:text-sm tracking-wider cursor-pointer disabled:opacity-40 ${
                  activeControls.nitro || hud.isNitroActive
                    ? 'bg-sky-400 border-sky-200 text-slate-950 shadow-lg'
                    : 'bg-[#0e1b2e]/90 border-sky-400/50 text-sky-300 hover:border-sky-300'
                }`}
              >
                <Zap className="w-4 h-4 fill-current" />
                <span>NITRO</span>
              </button>

              {/* Brake & Accelerate Pedals */}
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  type="button"
                  data-active={activeControls.brake}
                  aria-label="Brake"
                  {...bindControlPointer('brake')}
                  className={`race-control-btn w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border-2 flex flex-col items-center justify-center cursor-pointer ${
                    activeControls.brake
                      ? 'bg-red-500 border-red-300 text-white shadow-lg'
                      : 'bg-[#0b0f19]/85 border-red-500/45 text-red-200 hover:border-red-400'
                  }`}
                >
                  <span className="font-display text-sm sm:text-base font-bold">BRAKE</span>
                  <span className="text-[10px] text-red-300/90 mt-0.5">STOP</span>
                </button>

                <button
                  type="button"
                  data-active={activeControls.accelerate}
                  aria-label="Accelerate"
                  {...bindControlPointer('accelerate')}
                  className={`race-control-btn w-20 h-20 sm:w-24 sm:h-24 rounded-2xl border-2 flex flex-col items-center justify-center cursor-pointer ${
                    activeControls.accelerate
                      ? 'bg-emerald-500 border-emerald-200 text-slate-950 shadow-lg'
                      : 'bg-[#0b0f19]/85 border-emerald-500/55 text-emerald-300 hover:border-emerald-400'
                  }`}
                >
                  <Gauge className="w-6 h-6 sm:w-7 sm:h-7 mb-0.5" />
                  <span className="font-display text-xs sm:text-sm font-bold tracking-wide">
                    GAS
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* === START GAME OVERLAY === */}
      {hud.phase === 'start' && (
        <div className="absolute inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 bg-gradient-to-t from-[#0b0f19]/90 via-[#0b0f19]/30 to-[#0b0f19]/65">
          {/* Top Bar */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5 text-sm text-slate-200 font-medium">
              <Trophy className="w-4 h-4 text-amber-400" />
              <span>Best Distance</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-hud font-bold text-amber-400">
                {hud.highScore.toLocaleString()} m
              </span>
            </div>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="min-w-[44px] min-h-[44px] px-3 flex items-center gap-2 rounded-xl bg-[#0b0f19]/85 border border-white/15 text-sm font-medium text-white hover:bg-[#1a2235] transition-colors cursor-pointer"
            >
              {isMuted ? (
                <>
                  <VolumeX className="w-4 h-4 text-red-400" />
                  <span className="hidden sm:inline">Muted</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                  <span className="hidden sm:inline">Sound On</span>
                </>
              )}
            </button>
          </div>

          {/* Center Title & Play Action */}
          <div className="my-auto mx-auto max-w-lg w-full text-center">
            <p className="text-xs sm:text-sm font-semibold tracking-widest uppercase text-amber-400 mb-2">
              3D Arcade Highway Racing
            </p>
            <h1 className="font-display text-5xl sm:text-7xl font-bold italic tracking-tight text-white drop-shadow-md text-balance">
              SPEED <span className="text-red-500">RACER</span>
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-200 max-w-md mx-auto">
              Weave through highway traffic, trigger nitro boosts, and set a new distance record.
            </p>

            <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleStartOrRestart}
                className="w-full sm:w-auto min-w-[220px] min-h-[54px] px-8 py-3.5 rounded-2xl bg-red-600 hover:bg-red-500 active:scale-[0.98] text-white font-display font-bold text-xl tracking-wide flex items-center justify-center gap-2.5 shadow-xl cursor-pointer transition-all focus-visible:outline-2 focus-visible:outline-amber-400"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Play</span>
              </button>
            </div>
          </div>

          {/* Bottom Controls Guide */}
          <div className="mx-auto max-w-xl w-full rounded-2xl bg-[#0b0f19]/85 border border-white/15 px-4 py-3 text-center text-xs sm:text-sm text-slate-300">
            <span className="font-semibold text-white">Controls:</span>{' '}
            <span>On-screen Touch Pedals &amp; Steering</span>
            <span className="mx-2 text-slate-500" aria-hidden="true">
              ·
            </span>
            <span>Keyboard: A/D or Left/Right, W/Up Gas, S/Down Brake, Space Nitro</span>
          </div>
        </div>
      )}

      {/* === GAME OVER OVERLAY === */}
      {hud.phase === 'gameover' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#0b0f19]/75">
          <div className="max-w-md w-full rounded-2xl bg-[#111827] border border-white/15 p-6 sm:p-7 shadow-2xl text-center">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-semibold uppercase tracking-wider text-red-400">
                {hud.isNewRecord ? 'New Record Set' : 'Collision Detected'}
              </span>
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-white/5 border border-white/10 text-slate-200 hover:bg-white/10 cursor-pointer"
              >
                {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>

            <h2 className="font-display text-3xl sm:text-4xl font-bold italic text-white">
              {hud.isNewRecord ? 'NEW HIGH SCORE!' : 'RACE OVER'}
            </h2>

            {/* Metrics Grid */}
            <div className="mt-5 grid grid-cols-2 gap-3 text-left">
              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                <div className="text-xs text-slate-400">Distance</div>
                <div className="font-mono-hud text-2xl font-bold text-white mt-0.5">
                  {hud.distance.toLocaleString()} m
                </div>
              </div>

              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                <div className="text-xs text-slate-400">High Score</div>
                <div className="font-mono-hud text-2xl font-bold text-amber-400 mt-0.5">
                  {hud.highScore.toLocaleString()} m
                </div>
              </div>

              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                <div className="text-xs text-slate-400">Top Speed</div>
                <div className="font-mono-hud text-lg font-semibold text-sky-400 mt-0.5">
                  {hud.topSpeedKmh} km/h
                </div>
              </div>

              <div className="rounded-xl bg-white/5 border border-white/10 p-3.5">
                <div className="text-xs text-slate-400">Near Misses</div>
                <div className="font-mono-hud text-lg font-semibold text-emerald-400 mt-0.5">
                  {hud.nearMissCount}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartOrRestart}
              className="mt-6 w-full min-h-[52px] px-6 py-3.5 rounded-xl bg-red-600 hover:bg-red-500 active:scale-[0.98] text-white font-display font-bold text-lg tracking-wide flex items-center justify-center gap-2 shadow-lg cursor-pointer transition-all focus-visible:outline-2 focus-visible:outline-amber-400"
            >
              <RotateCcw className="w-5 h-5" />
              <span>Restart Game</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

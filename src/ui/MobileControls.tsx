import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Flame, Wind, Wrench } from 'lucide-react';
import { HudSnapshot, RaceEngine } from '../engine/raceEngine';
import { MobileControlSettings } from '../engine/storage';

interface MobileControlsProps {
  onPit: () => void;
  engine: RaceEngine | null;
  hud: HudSnapshot;
  mobile: MobileControlSettings;
}

export const MobileControls: React.FC<MobileControlsProps> = ({ engine, hud, mobile, onPit }) => {
  const [sliderVal, setSliderVal] = useState(0);
  const held = useRef(new Map<number,{axis:'steer'|'throttle'|'brake';value:number;target:HTMLElement}>());
  const sync = () => {
    let steer=0, brake=0, throttle:number|null=null;
    for (const {axis,value} of held.current.values()) {
      if (axis==='steer') steer=value;
      if (axis==='throttle') throttle=value;
      if (axis==='brake') brake=value;
    }
    setSliderVal(steer);
    engine?.setTouchControls(steer,brake ? 0 : throttle,brake);
  };
  const release = (e:React.PointerEvent<HTMLElement>) => {
    if (!held.current.delete(e.pointerId)) return;
    if (![...held.current.values()].some(p=>p.target===e.currentTarget)) delete e.currentTarget.dataset.held;
    sync();
  };
  const bind = (axis:'steer'|'throttle'|'brake', fixed?:number) => {
    const value = (e:React.PointerEvent<HTMLElement>) => {
      if (fixed!==undefined) return fixed;
      const r=e.currentTarget.getBoundingClientRect();
      return Math.max(-1,Math.min(1,2*(e.clientX-r.left)/r.width-1));
    };
    return {
      onPointerDown:(e:React.PointerEvent<HTMLElement>)=>{
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current.set(e.pointerId,{axis,value:value(e),target:e.currentTarget});
        e.currentTarget.dataset.held='true';
        sync();
      },
      onPointerMove:(e:React.PointerEvent<HTMLElement>)=>{
        const active=held.current.get(e.pointerId);
        if (fixed!==undefined || !active) return;
        active.value=value(e);
        sync();
      },
      onPointerUp:release,onPointerCancel:release,onLostPointerCapture:release,
    };
  };
  React.useEffect(()=>{
    const reset=()=>{
      for (const v of held.current.values()) delete v.target.dataset.held;
      held.current.clear();
      engine?.setTouchControls(0,null,0);
      setSliderVal(0);
    };
    window.addEventListener('blur',reset);
    return ()=>{window.removeEventListener('blur',reset);reset();};
  },[engine,mobile.steerMode,mobile.autoAccel]);

  if (mobile.showTouchControls === 'OFF') return null;

  return (
    <div className="gp-drive pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-3 pb-3 sm:px-5 sm:pb-4 safe-area-hud">
      {/* Left Hand: Steering Cluster (Buttons / Smooth Slider / Gyro indicator) */}
      <div className="pointer-events-auto flex items-end gap-2">
        {mobile.steerMode === 'BUTTONS' && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Rẽ trái"
              {...bind('steer',-1)}
              className="flex h-16 w-16 sm:h-18 sm:w-18 items-center justify-center rounded-xl border border-white/20 bg-zinc-950/75 text-white active:bg-red-600/80 active:scale-95 transition-transform"
            >
              <ChevronLeft className="h-8 w-8" />
            </button>
            <button
              type="button"
              aria-label="Rẽ phải"
              {...bind('steer',1)}
              className="flex h-16 w-16 sm:h-18 sm:w-18 items-center justify-center rounded-xl border border-white/20 bg-zinc-950/75 text-white active:bg-red-600/80 active:scale-95 transition-transform"
            >
              <ChevronRight className="h-8 w-8" />
            </button>
          </div>
        )}

        {mobile.steerMode === 'SLIDER' && (
          <div
            className="relative flex h-16 w-48 items-center rounded-xl border border-white/20 bg-zinc-950/80 px-3"
            {...bind('steer')}
          >
            <div className="h-1.5 w-full rounded bg-zinc-700" />
            <div
              className="absolute top-1/2 h-11 w-11 -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 border-red-500 bg-zinc-900 shadow-lg flex items-center justify-center font-display text-[10px] font-bold text-zinc-200"
              style={{ left: `${50 + sliderVal * 40}%` }}
            >
              LÁI
            </div>
          </div>
        )}

        {mobile.steerMode === 'GYRO' && (
          <div className="rounded-lg border border-white/15 bg-zinc-950/75 px-3 py-2 text-xs text-zinc-300">
            Nghiêng máy để đánh lái (Gyro)
          </div>
        )}
      </div>

      {/* Right Hand: DRS / ERS / BOX + Brake & Throttle Pedals */}
      <div className="pointer-events-auto flex flex-col items-end gap-2">
        {/* Quick Tactical Row */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Mở cánh gió DRS"
            onClick={() => engine?.toggleDrs()}
            className={`flex h-11 items-center gap-1.5 rounded-lg border px-3 font-display text-xs font-bold tracking-wider transition-colors ${
              hud.drsActive
                ? 'border-emerald-400 bg-emerald-600 text-white'
                : hud.drsAvailable
                  ? 'border-emerald-500/80 bg-zinc-950/85 text-emerald-400'
                  : 'border-white/15 bg-zinc-950/70 text-zinc-500'
            }`}
          >
            <Wind className="h-3.5 w-3.5" />
            DRS
          </button>

          <button
            type="button"
            aria-label="Chuyển chế độ pin ERS"
            onClick={() => engine?.cycleErsMode()}
            className={`flex h-11 items-center gap-1.5 rounded-lg border px-3 font-display text-xs font-bold tracking-wider transition-colors ${
              hud.ersMode === 'OVERTAKE'
                ? 'border-amber-400 bg-amber-500 text-zinc-950'
                : hud.ersMode === 'HARVEST'
                  ? 'border-sky-400 bg-sky-600/80 text-white'
                  : 'border-white/20 bg-zinc-950/80 text-zinc-200'
            }`}
          >
            <Flame className="h-3.5 w-3.5" />
            {hud.ersMode === 'OVERTAKE' ? 'ERS MAX' : hud.ersMode === 'HARVEST' ? 'SẠC' : 'ERS'}
          </button>

          <button
            type="button"
            aria-label="Gọi vào Pit"
            onClick={onPit}
            className={`flex h-11 items-center gap-1 rounded-lg border px-2.5 font-display text-xs font-bold transition-colors ${
              hud.pitRequested
                ? 'border-red-500 bg-red-600 text-white'
                : 'border-white/15 bg-zinc-950/80 text-zinc-300'
            }`}
          >
            <Wrench className="h-3.5 w-3.5" />
            BOX
          </button>
        </div>

        {/* Pedals */}
        <div className="flex items-end gap-2.5">
          <button
            type="button"
            aria-label="Phanh"
            {...bind('brake',1)}
              className="flex h-16 w-20 items-center justify-center rounded-xl border border-red-500/70 bg-red-950/80 font-display text-sm font-bold text-red-100 active:bg-red-600 active:scale-95 transition-transform"
          >
            PHANH
          </button>

          {!mobile.autoAccel && (
            <button
              type="button"
              aria-label="Chân ga"
              {...bind('throttle',1)}
              className="flex h-20 w-20 items-center justify-center rounded-xl border border-emerald-500/70 bg-emerald-950/80 font-display text-sm font-bold text-emerald-100 active:bg-emerald-600 active:scale-95 transition-transform"
            >
              GA
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

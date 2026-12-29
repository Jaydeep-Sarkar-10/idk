import React, { useEffect, useRef } from 'react';
import './FlutedBackdrop.css';

// 9 wide fluted flaps: balanced when idle; hovered flap stays crisp while others dim
const FLUTE_COUNT = 9;
const CENTER = (FLUTE_COUNT - 1) / 2;

const FLUTES = Array.from({ length: FLUTE_COUNT }, (_, i) => {
  const d = (i - CENTER) / CENTER; // -1 .. 0 .. +1
  const a = Math.abs(d);

  const baseAngle = i === CENTER ? 166 : 160;
  const tipStop = Math.round(1 + a * 3);
  const redStop = Math.round(6 + Math.pow(a, 0.85) * 16);
  const deepStop = Math.round(12 + Math.pow(a, 0.8) * 26);
  const baseStop = Math.round(17 + Math.pow(a, 0.78) * 34);

  return {
    key: i,
    isCenter: i === CENTER,
    baseAngle,
    tipStop,
    redStop,
    deepStop,
    baseStop,
    style: {
      '--flute-angle': `${baseAngle}deg`,
      '--flute-tip': `${tipStop}%`,
      '--flute-red': `${redStop}%`,
      '--flute-deep': `${deepStop}%`,
      '--flute-base': `${baseStop}%`,
      '--flute-glow': '0',
      '--flute-opacity': '0.78',
    },
  };
});

export function FlutedBackdrop() {
  const stripRefs = useRef([]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    let activeIndex = -1;
    let targetY = 0.25;
    let rafId = null;

    const currentGlow = new Float32Array(FLUTE_COUNT);
    const currentOpacity = new Float32Array(FLUTE_COUNT).fill(0.78);
    const currentShift = new Float32Array(FLUTE_COUNT);
    const currentAngle = Float32Array.from(FLUTES, (f) => f.baseAngle);

    const step = () => {
      let stillMoving = false;
      const lerp = 0.1;
      const hasActive = activeIndex >= 0;

      for (let i = 0; i < FLUTE_COUNT; i += 1) {
        const el = stripRefs.current[i];
        if (!el) continue;

        const flute = FLUTES[i];
        const dist = hasActive ? Math.abs(i - activeIndex) : -1;

        let goalGlow = 0;
        let goalOpacity = 0.78;
        let goalShift = 0;
        let goalAngle = flute.baseAngle;

        if (hasActive) {
          if (dist === 0) {
            goalGlow = 1;
            goalOpacity = 1;
            goalShift = 12 + (1 - targetY) * 8;
            goalAngle = flute.baseAngle - 4;
          } else if (dist === 1) {
            goalGlow = 0.55;
            goalOpacity = 0.72;
            goalShift = 6 + (1 - targetY) * 4;
            goalAngle = flute.baseAngle - 2;
          } else if (dist === 2) {
            goalGlow = 0.25;
            goalOpacity = 0.45;
            goalShift = 2.5;
            goalAngle = flute.baseAngle - 0.8;
          } else {
            goalGlow = 0;
            goalOpacity = 0.22;
            goalShift = 0;
            goalAngle = flute.baseAngle;
          }
        }

        currentGlow[i] += (goalGlow - currentGlow[i]) * lerp;
        currentOpacity[i] += (goalOpacity - currentOpacity[i]) * lerp;
        currentShift[i] += (goalShift - currentShift[i]) * lerp;
        currentAngle[i] += (goalAngle - currentAngle[i]) * lerp;

        if (
          Math.abs(goalGlow - currentGlow[i]) > 0.002 ||
          Math.abs(goalOpacity - currentOpacity[i]) > 0.002 ||
          Math.abs(goalShift - currentShift[i]) > 0.05 ||
          Math.abs(goalAngle - currentAngle[i]) > 0.02
        ) {
          stillMoving = true;
        }

        const shiftPct = Math.round(currentShift[i] * 0.75);
        el.style.setProperty('--flute-glow', currentGlow[i].toFixed(3));
        el.style.setProperty('--flute-opacity', currentOpacity[i].toFixed(3));
        el.style.setProperty('--flute-angle', `${currentAngle[i].toFixed(2)}deg`);
        el.style.setProperty('--flute-red', `${flute.redStop + shiftPct}%`);
        el.style.setProperty('--flute-deep', `${flute.deepStop + shiftPct}%`);
        el.style.setProperty('--flute-base', `${flute.baseStop + shiftPct}%`);
      }

      if (stillMoving) {
        rafId = window.requestAnimationFrame(step);
      } else {
        rafId = null;
      }
    };

    const kick = () => {
      if (rafId == null) {
        rafId = window.requestAnimationFrame(step);
      }
    };

    const handlePointerMove = (e) => {
      if (e.pointerType === 'touch') return;
      const xNorm = e.clientX / (window.innerWidth || 1);
      const nextIndex = Math.max(0, Math.min(FLUTE_COUNT - 1, Math.floor(xNorm * FLUTE_COUNT)));
      targetY = e.clientY / (window.innerHeight || 1);
      activeIndex = nextIndex;
      kick();
    };

    const handlePointerLeave = () => {
      activeIndex = -1;
      kick();
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerleave', handlePointerLeave, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerleave', handlePointerLeave);
      if (rafId != null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="fluted-backdrop" aria-hidden="true">
      {FLUTES.map((flute, idx) => (
        <div
          key={flute.key}
          ref={(node) => {
            stripRefs.current[idx] = node;
          }}
          className={`fluted-strip ${flute.isCenter ? 'is-center' : ''}`}
          style={flute.style}
        />
      ))}
    </div>
  );
}

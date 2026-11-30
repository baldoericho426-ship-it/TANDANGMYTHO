import { useRef, useState } from 'react';
import { computeJoystickVector } from '../utils/uiState';

interface VirtualThumbstickProps {
  onChange: (x: number, y: number, sprint: boolean) => void;
}

const MAX_RADIUS = 40;

export function VirtualThumbstick({ onChange }: VirtualThumbstickProps) {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [puck, setPuck] = useState({ x: 0, y: 0, active: false, sprint: false });

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const vec = computeJoystickVector(clientX - cx, clientY - cy, MAX_RADIUS);
    setPuck({ x: vec.puckX, y: vec.puckY, active: true, sprint: vec.sprint });
    onChange(vec.x, vec.y, vec.sprint);
  };

  const resetStick = () => {
    activePointerId.current = null;
    setPuck({ x: 0, y: 0, active: false, sprint: false });
    onChange(0, 0, false);
  };

  return (
    <div
      ref={baseRef}
      role="slider"
      aria-label="Walk movement joystick"
      aria-valuetext={puck.sprint ? 'Sprinting' : puck.active ? 'Walking' : 'Idle'}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (activePointerId.current !== null) return;
        activePointerId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        e.stopPropagation();
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        e.stopPropagation();
        resetStick();
      }}
      onPointerCancel={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        resetStick();
      }}
      className={`relative w-[112px] h-[112px] rounded-full select-none touch-none flex items-center justify-center transition-colors duration-150 ${
        puck.sprint
          ? 'bg-[#26101B]/92 border border-[#D4AF37]'
          : 'bg-[#1D0F1C]/86 border border-[#D4AF37]/34'
      }`}
    >
      {/* Inner sprint threshold ring */}
      <div
        aria-hidden="true"
        className={`w-[72px] h-[72px] rounded-full border border-dashed pointer-events-none transition-colors ${
          puck.sprint ? 'border-[#D4AF37]/75' : 'border-[#D4AF37]/22'
        }`}
      />

      <span className="absolute top-1.5 font-mono text-[8px] font-semibold tracking-widest text-[#C6B7A9] pointer-events-none">
        {puck.sprint ? 'RUN' : 'N'}
      </span>

      {/* Analog Draggable Puck */}
      <div
        aria-hidden="true"
        className={`absolute w-11 h-11 rounded-full pointer-events-none border flex items-center justify-center ${
          puck.sprint
            ? 'bg-[#D4AF37] border-[#FAF3E3]'
            : puck.active
              ? 'bg-[#4A1426] border-[#D4AF37]/85'
              : 'bg-[#2E1422] border-[#D4AF37]/45'
        }`}
        style={{
          transform: `translate3d(${puck.x}px, ${puck.y}px, 0)`,
          transition: puck.active ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <span
          className={`w-2 h-2 rounded-full ${
            puck.sprint ? 'bg-[#240A10]' : 'bg-[#F2D28B]'
          }`}
        />
      </div>
    </div>
  );
}

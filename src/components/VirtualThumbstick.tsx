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
      className={`relative w-[116px] h-[116px] rounded-full select-none touch-none flex items-center justify-center transition-colors duration-150 ${
        puck.sprint
          ? 'bg-maroon-deep/75 border-2 border-gold-bright shadow-[0_0_20px_rgba(255,210,117,0.45)]'
          : 'bg-maroon-deep/65 border border-gold/45 shadow-[0_8px_22px_rgba(0,0,0,0.55)]'
      }`}
    >
      {/* Inner sprint threshold ring */}
      <div
        aria-hidden="true"
        className={`w-[74px] h-[74px] rounded-full border border-dashed pointer-events-none transition-colors ${
          puck.sprint ? 'border-gold-bright/80' : 'border-gold/25'
        }`}
      />

      {/* Directional tick hints */}
      <span className="absolute top-1.5 text-[8px] font-bold tracking-widest text-gold-bright/65 pointer-events-none">
        {puck.sprint ? 'RUN' : 'N'}
      </span>

      {/* Analog Draggable Puck */}
      <div
        aria-hidden="true"
        className={`absolute w-12 h-12 rounded-full pointer-events-none border flex items-center justify-center ${
          puck.sprint
            ? 'bg-gradient-to-br from-gold-pale via-gold-bright to-gold border-white/80 shadow-[0_0_14px_rgba(255,210,117,0.85)]'
            : puck.active
              ? 'bg-gradient-to-br from-maroon-light to-maroon border-gold-bright shadow-[0_4px_14px_rgba(0,0,0,0.65)]'
              : 'bg-gradient-to-br from-maroon/90 to-maroon-deep border-gold/65 shadow-[0_4px_12px_rgba(0,0,0,0.6)]'
        }`}
        style={{
          transform: `translate3d(${puck.x}px, ${puck.y}px, 0)`,
          transition: puck.active ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <span
          className={`w-2.5 h-2.5 rounded-full ${
            puck.sprint ? 'bg-maroon-deep' : 'bg-gold-bright/85'
          }`}
        />
      </div>
    </div>
  );
}

import { Eye, Minus, Plane, Plus, RotateCcw, RotateCw, Scan } from 'lucide-react';
import { camera, useCamera } from '../../stores/camera.ts';
import { IconButton } from '../../design-system/Button.tsx';
import { cx } from '../../utilities/cx.ts';

/**
 * Compass needle for true north. The camera heading is measured from grid north; true north lies
 * `gridConvergenceDeg` clockwise of grid north (UTM 43N, about +0.34° at Lahore).
 */
export function compassRotation(headingDeg: number, gridConvergenceDeg: number): number {
  return gridConvergenceDeg - headingDeg;
}

export function Compass({ gridConvergenceDeg }: { gridConvergenceDeg: number }) {
  const heading = useCamera((s) => s.headingDeg);
  const rotation = compassRotation(heading, gridConvergenceDeg);
  // Bearing from true north, the north people know.
  const bearing = Math.round((((heading - gridConvergenceDeg) % 360) + 360) % 360) % 360;
  return (
    <button
      type="button"
      onClick={() => camera()?.rotate(heading > 180 ? 360 - heading : -heading)}
      className="grid size-11 place-items-center rounded-full border border-line bg-surface-1/90 backdrop-blur hover:border-line-strong"
      aria-label={`Compass: facing ${bearing}° from north. Turn to face north.`}
      title="Face north"
    >
      <svg viewBox="-22 -22 44 44" className="size-9" aria-hidden style={{ transform: `rotate(${rotation}deg)` }}>
        <text y="-12.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#f0f2f5">
          N
        </text>
        <path d="M0 -10 L4.5 1 L-4.5 1 Z" fill="#f4bbd0" />
        <path d="M0 12 L4.5 1 L-4.5 1 Z" fill="#5d6274" />
      </svg>
    </button>
  );
}

export function CameraControls({ gridConvergenceDeg, className }: { gridConvergenceDeg: number; className?: string }) {
  const view = useCamera((s) => s.view);
  const setView = useCamera((s) => s.setView);
  return (
    <div role="toolbar" aria-label="Camera" aria-orientation="vertical" data-tour="camera" className={cx('flex flex-col items-center gap-1.5', className)}>
      <Compass gridConvergenceDeg={gridConvergenceDeg} />
      <div className="panel flex flex-col p-1">
        <IconButton icon={Plus} label="Zoom in" onClick={() => camera()?.zoom(1)} />
        <IconButton icon={Minus} label="Zoom out" onClick={() => camera()?.zoom(-1)} />
        <IconButton icon={RotateCcw} label="Rotate left" onClick={() => camera()?.rotate(-30)} />
        <IconButton icon={RotateCw} label="Rotate right" onClick={() => camera()?.rotate(30)} />
        <IconButton
          icon={view === 'aerial' ? Eye : Plane}
          label={view === 'aerial' ? 'Switch to street view' : 'Switch to aerial view'}
          onClick={() => setView(view === 'aerial' ? 'street' : 'aerial')}
        />
        <IconButton icon={Scan} label="Reset the camera" onClick={() => camera()?.reset()} />
      </div>
    </div>
  );
}

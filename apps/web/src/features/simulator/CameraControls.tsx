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
      className="grid size-11 place-items-center rounded-full hover:bg-ink/[0.07]"
      aria-label={`Compass: facing ${bearing}° from north. Turn to face north.`}
      title="Face north"
    >
      <svg viewBox="-22 -22 44 44" className="size-9" aria-hidden style={{ transform: `rotate(${rotation}deg)` }}>
        <text y="-12.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#f3ede3">
          N
        </text>
        <path d="M0 -10 L4.5 1 L-4.5 1 Z" fill="#f0bcc8" />
        <path d="M0 12 L4.5 1 L-4.5 1 Z" fill="#6d655b" />
      </svg>
    </button>
  );
}

export function CameraControls({ gridConvergenceDeg, className }: { gridConvergenceDeg: number; className?: string }) {
  const view = useCamera((s) => s.view);
  const setView = useCamera((s) => s.setView);
  return (
    <div role="toolbar" aria-label="Camera" aria-orientation="vertical" data-tour="camera" className={cx('panel flex flex-col rounded-full! p-1', className)}>
      <Compass gridConvergenceDeg={gridConvergenceDeg} />
        <IconButton icon={Plus} label="Zoom in" onClick={() => camera()?.zoom(1)} />
        <IconButton icon={Minus} label="Zoom out" onClick={() => camera()?.zoom(-1)} />
        <div aria-hidden className="mx-2.5 my-1 h-px bg-line max-md:hidden" />
        <IconButton className="max-md:hidden" icon={RotateCcw} label="Rotate left" onClick={() => camera()?.rotate(-30)} />
        <IconButton className="max-md:hidden" icon={RotateCw} label="Rotate right" onClick={() => camera()?.rotate(30)} />
        <IconButton
          icon={view === 'aerial' ? Eye : Plane}
          label={view === 'aerial' ? 'Switch to street view' : 'Switch to aerial view'}
          onClick={() => setView(view === 'aerial' ? 'street' : 'aerial')}
        />
        <IconButton icon={Scan} label="Reset the camera" onClick={() => camera()?.reset()} />
    </div>
  );
}

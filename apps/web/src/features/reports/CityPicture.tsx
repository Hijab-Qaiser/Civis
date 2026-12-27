import { useState } from 'react';
import type { GameState } from '@civis/engine';
import { MoveHorizontal } from 'lucide-react';
import { gameKey } from '../../stores/records.ts';
import { useSnapshot } from '../../stores/snapshot.ts';
import { regionPicture } from '../scenarios/region-pictures.ts';
import { cx } from '../../utilities/cx.ts';

/** This game's pictures, if the city has been on screen since the page loaded. */
export const useCityPictures = (state: GameState) => {
  const key = gameKey(state);
  return useSnapshot((s) => (s.image?.gameKey === key ? s.image : null));
};

const TAG = 'pointer-events-none absolute bottom-4 rounded-full bg-midnight/80 px-3 py-1.5 text-[12px] text-ink';

/**
 * The player's own city. With something built it is a before/after comparison of one view: drag, or
 * use the arrow keys, to wipe between the two.
 */
export function CityPicture({ state, regionName, className }: { state: GameState; regionName: string; className?: string }) {
  const pictures = useCityPictures(state);
  const [at, setAt] = useState(50);
  const frame = cx('relative overflow-hidden rounded-3xl bg-surface-2', className);
  const fill = 'absolute inset-0 size-full object-cover';

  if (!pictures) {
    const src = regionPicture(state.regionId);
    return (
      <figure className={frame}>
        {src ? <img src={src} alt={`${regionName}, Lahore, before you built anything: a 3D view drawn from OpenStreetMap data.`} className={fill} /> : null}
        <figcaption className={cx(TAG, 'left-4')}>Before you built</figcaption>
      </figure>
    );
  }
  const alt = `Your city in ${regionName}, Lahore, at turn ${pictures.turn}: a simulated 3D view drawn from OpenStreetMap data.`;
  if (!pictures.before) {
    return (
      <figure className={frame}>
        <img src={pictures.after} alt={alt} className={fill} />
        <figcaption className={cx(TAG, 'left-4')}>Turn {pictures.turn}</figcaption>
      </figure>
    );
  }
  return (
    <figure className={cx(frame, 'select-none')}>
      <img src={pictures.after} alt={alt} draggable={false} className={fill} />
      <img src={pictures.before} alt="The same view before you built." draggable={false} className={fill} style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
      <input
        type="range"
        min={0}
        max={100}
        value={at}
        onChange={(e) => setAt(Number(e.target.value))}
        aria-label="Compare before and after"
        aria-valuetext={`${at}% before, ${100 - at}% after`}
        className="peer absolute inset-0 z-10 size-full cursor-ew-resize touch-pan-y opacity-0"
      />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 w-px bg-ink" style={{ left: `${at}%` }} />
      <span aria-hidden className="pointer-events-none absolute top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-ink text-midnight peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-ink" style={{ left: `${at}%` }}>
        <MoveHorizontal className="size-[18px]" />
      </span>
      <figcaption>
        <span className={cx(TAG, 'left-4 transition-opacity', at < 14 && 'opacity-0')}>Before</span>
        <span className={cx(TAG, 'right-4 transition-opacity', at > 86 && 'opacity-0')}>Turn {pictures.turn}</span>
      </figcaption>
    </figure>
  );
}

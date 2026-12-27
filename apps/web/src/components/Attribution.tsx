/**
 * Map attribution and the simulation disclosure. The attribution is required on every map view
 * (ODbL, see docs/data-licenses.md); the text and link come from the dataset manifest when it is
 * loaded, with the same required wording as a fallback.
 */
import { useMapAttribution } from '../engine-adapter/session.ts';
import { cx } from '../utilities/cx.ts';

export const OSM_ATTRIBUTION_TEXT = '© OpenStreetMap contributors';
export const OSM_COPYRIGHT_URL = 'https://www.openstreetmap.org/copyright';

export const SIMULATION_DISCLOSURE =
  'Civis is an educational urban planning simulator. Geographic data is based on OpenStreetMap; simulated outcomes are illustrative and not official engineering forecasts.';

export function MapAttribution({ className }: { className?: string }) {
  const att = useMapAttribution();
  return (
    <a
      href={att?.url ?? OSM_COPYRIGHT_URL}
      target="_blank"
      rel="noreferrer noopener"
      className={cx('inline-flex min-h-6 items-center rounded px-1.5 text-[11px] text-muted underline-offset-2 hover:text-ink hover:underline', className)}
    >
      {att?.text ?? OSM_ATTRIBUTION_TEXT}
    </a>
  );
}

export function SimulationDisclosure({ className }: { className?: string }) {
  return <p className={cx('text-[12px] leading-relaxed text-faint', className)}>{SIMULATION_DISCLOSURE}</p>;
}

/** One line for the city view; the full statement is its tooltip and is read to screen readers. */
export function SimulationNote({ className }: { className?: string }) {
  return (
    <p title={SIMULATION_DISCLOSURE} className={cx('text-[11px] text-muted', className)}>
      Simulated, not a forecast<span className="sr-only">. {SIMULATION_DISCLOSURE}</span>
    </p>
  );
}

export function CreatorCredit({ className }: { className?: string }) {
  return <p className={cx('text-[12px] text-muted', className)}>Designed and developed by Hijab Qaiser</p>;
}

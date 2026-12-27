import { Wordmark } from '../design-system/Wordmark.tsx';

export function FullscreenLoader({ label, detail }: { label: string; detail?: string }) {
  return (
    <div role="status" aria-live="polite" className="grid min-h-full place-items-center bg-midnight">
      <div className="flex flex-col items-center gap-4">
        <Wordmark size="md" />
        <div className="h-0.5 w-40 overflow-hidden rounded-full bg-white/10">
          <div className="h-full w-1/3 animate-[civis-load_1.2s_ease-in-out_infinite] rounded-full bg-mint" />
        </div>
        <p className="text-sm text-muted">{label}</p>
        {detail ? <p className="max-w-xs text-center text-[12px] text-faint">{detail}</p> : null}
      </div>
      <style>{'@keyframes civis-load{0%{transform:translateX(-100%)}100%{transform:translateX(300%)}}'}</style>
    </div>
  );
}

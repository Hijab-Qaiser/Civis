import { useRef, useState } from 'react';
import { BookOpen, Download, Play, RotateCcw, Trash2, Upload } from 'lucide-react';
import { useEngine, useGameState, usePersistentSaves } from '../../engine-adapter/engine-context.tsx';
import { resumeSave, useResumableSaves } from '../../engine-adapter/session.ts';
import { navigate } from '../../routes/router.ts';
import { useRecords } from '../../stores/records.ts';
import { presentErrors } from '../../engine-adapter/errors.ts';
import { Button } from '../../design-system/Button.tsx';
import { Dialog } from '../../design-system/Dialog.tsx';
import { SegmentedControl, Toggle } from '../../design-system/controls.tsx';
import { PageHeader } from '../../components/PageHeader.tsx';
import { MapAttribution, SimulationDisclosure } from '../../components/Attribution.tsx';
import { useSettings, type GraphicsQuality, type MotionPreference } from '../../stores/settings.ts';
import { toast } from '../../stores/toasts.ts';
import { formatPC } from '../../utilities/format.ts';

export default function SettingsPage() {
  const s = useSettings();
  const engine = useEngine();
  const persistent = usePersistentSaves();
  const [version, refresh] = useState(0);
  const saves = useResumableSaves(version);
  const [confirmSlot, setConfirmSlot] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const game = useGameState();
  const fileInput = useRef<HTMLInputElement>(null);
  const scenarioNames = new Map(engine.getAvailableScenarios().map((x) => [x.id, x.name]));
  const records = useRecords((r) => r.records);

  const resume = async (slot: string) => {
    setBusy(slot);
    const r = await resumeSave(engine, slot);
    setBusy(null);
    if (r.ok) navigate('/play');
    else toast({ tone: 'error', title: 'This save could not be opened', body: presentErrors(r.errors).headline });
  };
  const exportCurrent = () => {
    if (!game) return;
    const r = engine.exportGame(`Exported ${new Date().toLocaleDateString()}`);
    if (!r.ok) return toast({ tone: 'error', title: 'Export failed', body: presentErrors(r.errors).headline });
    const url = URL.createObjectURL(new Blob([r.value], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `civis-${game.scenarioId ?? 'sandbox'}-turn-${game.turn}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast({ tone: 'success', title: 'Game file created', body: 'Keep it to continue on another browser with Import.' });
  };
  const importFile = async (file: File) => {
    if (file.size > 5_000_000) return toast({ tone: 'error', title: 'That file is too large to be a Civis save' });
    setBusy('import');
    const r = await engine.importGame(await file.text());
    setBusy(null);
    if (r.ok) {
      toast({ tone: 'success', title: 'Game imported' });
      navigate('/play');
    } else toast({ tone: 'error', title: 'This file could not be imported', body: presentErrors(r.errors).headline });
  };

  const remove = (slot: string) => {
    const r = engine.deleteSave(slot);
    setConfirmSlot(null);
    if (r.ok) {
      toast({ tone: 'success', title: 'Save deleted' });
      refresh((n) => n + 1);
    } else toast({ tone: 'error', title: 'Could not delete the save', body: presentErrors(r.errors).headline });
  };

  return (
    <main id="main" tabIndex={-1} className="min-h-full pb-12 outline-none">
      <PageHeader title="Settings" />
      <div className="mx-auto grid max-w-3xl gap-4 px-5 pt-6 md:px-8">
        <section aria-labelledby="gfx" className="panel p-5">
          <h2 id="gfx" className="text-lg font-semibold">
            Graphics
          </h2>
          <div className="mt-3 space-y-3">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <div>
                <p className="text-sm">Quality</p>
                <p className="text-[13px] text-muted">Auto lowers resolution and effects when the frame rate drops.</p>
              </div>
              <SegmentedControl<GraphicsQuality>
                label="Graphics quality"
                value={s.graphicsQuality}
                onChange={(graphicsQuality) => s.update({ graphicsQuality })}
                options={[
                  { value: 'auto', label: 'Auto' },
                  { value: 'low', label: 'Low' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'high', label: 'High' },
                ]}
              />
            </div>
            <Toggle label="Ambient animation" description="Decorative vehicles and weather. These are visual simulation elements, not real traffic or weather." checked={s.ambientAnimation} onChange={(ambientAnimation) => s.update({ ambientAnimation })} />
            <Toggle label="Performance overlay" description="Shows frame rate, draw calls and triangles, for measuring on your own device." checked={s.showPerformanceOverlay} onChange={(showPerformanceOverlay) => s.update({ showPerformanceOverlay })} />
          </div>
        </section>

        <section aria-labelledby="map" className="panel p-5">
          <h2 id="map" className="text-lg font-semibold">
            Map honesty
          </h2>
          <div className="mt-3 space-y-3">
            <Toggle
              label="Mark estimated building heights"
              description="Buildings without a mapped height are drawn lighter with a dashed roof edge. Their height is estimated from the building type."
              checked={s.distinguishEstimatedHeights}
              onChange={(distinguishEstimatedHeights) => s.update({ distinguishEstimatedHeights })}
            />
            <Toggle
              label="Illustrative massing"
              description="Adds grey, translucent, unnamed blocks where OpenStreetMap has no buildings, to suggest density. They are illustrative only, not mapped, and cannot be selected."
              checked={s.illustrativeMassing}
              onChange={(illustrativeMassing) => s.update({ illustrativeMassing })}
            />
          </div>
        </section>

        <section aria-labelledby="motion" className="panel p-5">
          <h2 id="motion" className="text-lg font-semibold">
            Motion and camera
          </h2>
          <div className="mt-3 space-y-4">
            <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
              <p className="text-sm">Reduce motion</p>
              <SegmentedControl<MotionPreference>
                label="Reduce motion"
                value={s.reducedMotion}
                onChange={(reducedMotion) => s.update({ reducedMotion })}
                options={[
                  { value: 'system', label: 'Follow system' },
                  { value: 'on', label: 'Reduce' },
                  { value: 'off', label: 'Full motion' },
                ]}
              />
            </div>
            <SpeedSlider label="Camera rotate speed" value={s.cameraRotateSpeed} onChange={(cameraRotateSpeed) => s.update({ cameraRotateSpeed })} />
            <SpeedSlider label="Camera zoom speed" value={s.cameraZoomSpeed} onChange={(cameraZoomSpeed) => s.update({ cameraZoomSpeed })} />
          </div>
        </section>

        <section aria-labelledby="saves" className="panel p-5">
          <h2 id="saves" className="text-lg font-semibold">
            Saved games
          </h2>
          <p className="mt-1 text-[13px] text-muted">
            {persistent ? 'Saves are stored only in this browser. Nothing is sent anywhere, and no personal information is saved.' : 'This browser is blocking local storage, so saves last only until you close the tab.'}
          </p>
          {saves.length === 0 ? (
            <p className="mt-3 text-sm text-faint">No saved games yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line">
              {saves.map((sv) => (
                <li key={sv.slot} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{sv.label || sv.slot}</p>
                    <p className="num text-[12px] text-muted">
                      {sv.settings.mode === 'sandbox' ? 'Sandbox' : (scenarioNames.get(sv.settings.scenarioId ?? '') ?? sv.settings.scenarioId)} · {sv.settings.difficulty} · turn {sv.summary.turn} · {formatPC(sv.summary.balance, { unlimited: sv.settings.unlimitedBudget })} · {new Date(sv.savedAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button size="sm" icon={Play} loading={busy === sv.slot} disabled={busy !== null} onClick={() => resume(sv.slot)} aria-label={`Continue ${sv.label || sv.slot}`}>
                      Continue
                    </Button>
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setConfirmSlot(sv.slot)} aria-label={`Delete save ${sv.label || sv.slot}`}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
            <Button size="sm" icon={Download} disabled={!game} onClick={exportCurrent} title={game ? undefined : 'Start or continue a game first'}>
              Export current game
            </Button>
            <Button size="sm" icon={Upload} loading={busy === 'import'} disabled={busy !== null} onClick={() => fileInput.current?.click()}>
              Import a game file
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = '';
                if (f) void importFile(f);
              }}
            />
          </div>
          <p className="mt-2 text-[12px] text-faint">Game files are plain JSON with your city and settings only. They are checked before loading.</p>
          {Object.keys(records).length > 0 ? (
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
              <p className="text-[13px] text-muted">Challenge records (best scores) for {Object.keys(records).length} scenario and difficulty pair{Object.keys(records).length === 1 ? '' : 's'}.</p>
              <Button size="sm" variant="ghost" icon={Trash2} onClick={() => { useRecords.getState().clear(); toast({ tone: 'success', title: 'Challenge records cleared' }); }}>
                Clear records
              </Button>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="help" className="panel p-5">
          <h2 id="help" className="text-lg font-semibold">
            Help
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button icon={BookOpen} onClick={() => { s.update({ tutorialCompleted: false }); toast({ tone: 'info', title: 'The quick tour will start next time you open a city', body: 'You can also start it any time with the ? button in the city.' }); }}>
              Replay the tutorial
            </Button>
            <Button icon={RotateCcw} variant="ghost" onClick={() => { s.reset(); toast({ tone: 'success', title: 'Settings restored to defaults' }); }}>
              Restore default settings
            </Button>
          </div>
        </section>

        <div className="space-y-2 px-1">
          <SimulationDisclosure />
          <MapAttribution className="-ml-1.5" />
        </div>
      </div>

      <Dialog
        open={confirmSlot !== null}
        onClose={() => setConfirmSlot(null)}
        title="Delete this save?"
        description="This cannot be undone."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmSlot(null)}>
              Keep it
            </Button>
            <Button variant="danger" icon={Trash2} onClick={() => confirmSlot && remove(confirmSlot)}>
              Delete save
            </Button>
          </>
        }
      />
    </main>
  );
}

function SpeedSlider({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
      <span className="text-sm">{label}</span>
      <span className="flex items-center gap-3">
        <input type="range" min={0.5} max={2} step={0.1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-11 w-48 accent-[var(--color-blue)]" />
        <span className="num w-10 text-right text-[13px] text-muted">{value.toFixed(1)}×</span>
      </span>
    </label>
  );
}

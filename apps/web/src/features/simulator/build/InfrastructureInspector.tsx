import { useState } from 'react';
import type { GameState } from '@civis/engine';
import { DEFAULT_ECONOMY_RULES } from '@civis/engine';
import { ArrowUpCircle, MapPin, Move, RotateCcw, RotateCw, Trash2, X } from 'lucide-react';
import { useEngine, useEngineRead } from '../../../engine-adapter/engine-context.tsx';
import { useMapUi } from '../../../stores/map-ui.ts';
import { useBuild } from '../../../stores/build.ts';
import { camera } from '../../../stores/camera.ts';
import { Button, IconButton } from '../../../design-system/Button.tsx';
import { Dialog } from '../../../design-system/Dialog.tsx';
import { formatNumber, formatPC } from '../../../utilities/format.ts';
import { feeFor, runAction } from './build-actions.ts';
import { CATEGORY_BY_ID } from './categories.ts';

const pct = (rate: number) => `${Math.round(rate * 100)}%`;

export function InfrastructureInspector({ state, className }: { state: GameState; className?: string }) {
  const engine = useEngine();
  const selected = useMapUi((s) => s.selected);
  const select = useMapUi((s) => s.select);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const catalog = useEngineRead((e) => e.getInfrastructureCatalog());
  const simulation = useEngineRead((e) => {
    const r = e.calculateMetrics();
    return r.ok ? r.value : null;
  });
  const item = selected?.kind === 'infrastructure' ? state.infrastructure.find((i) => i.id === selected.id) : undefined;
  if (!item) return null;

  const def = catalog.find((c) => c.definition.id === item.definitionId)?.definition;
  const contribution = simulation?.items.find((i) => i.infrastructureId === item.id);
  const fees = feeFor(item, state.turn);
  const movable = item.placement.mode === 'site' || item.placement.mode === 'roadside';
  const rotatable = item.placement.mode === 'site';
  const over = state.status !== 'active';
  const category = CATEGORY_BY_ID[item.category];
  const position = item.placement.position;
  const unit = def?.cost.unit === 'perMetre' ? 'm' : def?.cost.unit === 'perSquareMetre' ? 'm²' : null;

  const upgradeCost = (cost: number) => (def?.cost.unit === 'perMetre' ? cost * item.quantity : cost);

  return (
    <section aria-label="Selected infrastructure" className={className}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-lavender">
            <category.icon aria-hidden className="size-3.5" /> {item.origin === 'blueprint' ? 'Your design' : category.label} · simulated
          </p>
          <h2 className="mt-1 truncate text-lg font-semibold">{item.name}</h2>
        </div>
        <div className="-mr-2 -mt-1 flex">
          {position ? <IconButton icon={MapPin} label="Centre the camera here" onClick={() => camera()?.focus(position.x, position.z, 60)} /> : null}
          <IconButton icon={X} label="Close" onClick={() => select(null)} />
        </div>
      </div>

      <dl className="num mt-2 grid grid-cols-2 gap-x-4 gap-y-1.5 text-[13px]">
        <dt className="text-muted">Built</dt>
        <dd className="text-right">Turn {item.builtTurn}</dd>
        <dt className="text-muted">Invested</dt>
        <dd className="text-right">{formatPC(item.totalInvested)}</dd>
        {unit ? (
          <>
            <dt className="text-muted">Size</dt>
            <dd className="text-right">
              {formatNumber(Math.round(item.quantity))} {unit}
            </dd>
          </>
        ) : null}
        {contribution ? (
          <>
            <dt className="text-muted">Effectiveness</dt>
            <dd className="text-right">{Math.round(contribution.effectiveness * 100)}%</dd>
          </>
        ) : null}
      </dl>
      {contribution ? <p className="mt-1.5 text-[12px] leading-snug text-muted">{contribution.note}</p> : null}
      {item.blueprint ? (
        <p className="mt-1.5 text-[12px] text-muted">
          Built from “{item.blueprint.name}” version {item.blueprint.version}. Later edits to the design do not change it.
        </p>
      ) : null}

      {def && def.upgrades.length > 0 ? (
        <>
          <h3 className="mt-4 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Upgrades</h3>
          <ul className="mt-1 space-y-1.5">
            {def.upgrades.map((u) => {
              const installed = item.upgrades.includes(u.id);
              const cost = upgradeCost(u.cost);
              return (
                <li key={u.id} className="rounded-xl border border-line bg-surface-2 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium">{u.name}</span>
                    {installed ? (
                      <span className="text-[12px] text-mint">Installed</span>
                    ) : (
                      <Button size="sm" variant="build" icon={ArrowUpCircle} disabled={over} onClick={() => runAction(engine.upgradeInfrastructure({ id: item.id, upgradeId: u.id }), `Upgraded ${item.name}: ${u.name}`)}>
                        {formatPC(cost)}
                      </Button>
                    )}
                  </div>
                  <p className="mt-0.5 text-[12px] leading-snug text-muted">{u.description}</p>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}

      <h3 className="mt-4 text-[11px] font-medium uppercase tracking-[0.12em] text-faint">Change</h3>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {movable ? (
          <Button
            size="sm"
            icon={Move}
            disabled={over}
            onClick={() => {
              select(null);
              useBuild.getState().start({ kind: 'move', infrastructureId: item.id, name: item.name }, item.placement.rotationDeg);
            }}
          >
            Move
          </Button>
        ) : null}
        {rotatable ? (
          <>
            <Button size="sm" icon={RotateCcw} disabled={over} onClick={() => runAction(engine.rotateInfrastructure({ id: item.id, rotationDeg: item.placement.rotationDeg - 15 }), `Rotated ${item.name}`)}>
              15°
            </Button>
            <Button size="sm" icon={RotateCw} disabled={over} onClick={() => runAction(engine.rotateInfrastructure({ id: item.id, rotationDeg: item.placement.rotationDeg + 15 }), `Rotated ${item.name}`)}>
              15°
            </Button>
          </>
        ) : null}
        <Button size="sm" variant="danger" icon={Trash2} disabled={over} onClick={() => setConfirmRemove(true)}>
          Remove
        </Button>
      </div>
      <p className="mt-2 text-[12px] leading-snug text-faint">
        {movable || rotatable ? (fees.relocation === 0 ? 'Moving or rotating is free this turn. ' : `Moving or rotating costs ${formatPC(fees.relocation)} (${pct(DEFAULT_ECONOMY_RULES.relocationFeeRate)} of the investment). `) : 'Upgrades to mapped roads, roofs and stops cannot be moved. '}
      </p>

      <Dialog
        open={confirmRemove}
        onClose={() => setConfirmRemove(false)}
        title={`Remove ${item.name}?`}
        description={
          fees.removal.fee === 0
            ? `It was built this turn, so the full ${formatPC(fees.removal.refund)} invested is refunded.`
            : `It was built in turn ${item.builtTurn}. Demolition costs ${formatPC(fees.removal.fee)} (${pct(DEFAULT_ECONOMY_RULES.demolitionFeeRate)} of the investment) and nothing is refunded.`
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmRemove(false)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              onClick={() => {
                setConfirmRemove(false);
                if (runAction(engine.removeInfrastructure(item.id), `Removed ${item.name}`)) select(null);
              }}
            >
              Remove
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-muted">You can undo this.</p>
      </Dialog>
    </section>
  );
}

import { ChartNoAxesColumn, Hammer, Hourglass, Target } from 'lucide-react';
import { Dialog } from '../../design-system/Dialog.tsx';
import { LinkButton } from '../../design-system/Button.tsx';
import { href } from '../../routes/router.ts';

const STEPS = [
  { icon: Target, title: 'Pick a challenge', text: 'Each has goals and a turn limit.' },
  { icon: Hammer, title: 'Build', text: 'See the cost and effect before you commit.' },
  { icon: Hourglass, title: 'End the turn', text: 'A month passes. Income arrives, upkeep is paid.' },
  { icon: ChartNoAxesColumn, title: 'Watch the city', text: 'Six scores show what your choices changed.' },
] as const;

export function HowToPlay({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="How to Play"
      footer={
        <LinkButton href={href('/scenarios')} variant="primary" onClick={onClose}>
          Play Civis
        </LinkButton>
      }
    >
      <ol className="space-y-5">
        {STEPS.map((s) => (
          <li key={s.title} className="flex gap-4">
            <s.icon aria-hidden className="mt-0.5 size-5 shrink-0 text-muted" strokeWidth={1.6} />
            <div>
              <p className="font-medium">{s.title}</p>
              <p className="mt-0.5 text-sm text-muted">{s.text}</p>
            </div>
          </li>
        ))}
      </ol>
    </Dialog>
  );
}

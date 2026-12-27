import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Meter, SegmentedControl, Toggle } from './controls.tsx';

function Harness() {
  const [v, setV] = useState<'a' | 'b' | 'c'>('a');
  const [on, setOn] = useState(false);
  return (
    <>
      <SegmentedControl label="Pick" value={v} onChange={setV} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }]} />
      <Toggle label="Feature" checked={on} onChange={setOn} />
    </>
  );
}

describe('design-system controls', () => {
  it('segmented control is a radio group operable with arrow keys', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const a = screen.getByRole('radio', { name: 'A' });
    expect(a).toHaveAttribute('aria-checked', 'true');
    a.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('radio', { name: 'B' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'B' })).toHaveFocus();
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(screen.getByRole('radio', { name: 'C' })).toHaveAttribute('aria-checked', 'true');
  });

  it('toggle exposes its state as a switch', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const sw = screen.getByRole('switch', { name: 'Feature' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    await user.click(sw);
    expect(sw).toHaveAttribute('aria-checked', 'true');
  });

  it('meter announces its value and target, not only a colour', () => {
    render(<Meter label="Mobility" value={48.8} target={65} />);
    const m = screen.getByRole('meter', { name: 'Mobility' });
    expect(m).toHaveAttribute('aria-valuenow', '48.8');
    expect(m).toHaveAttribute('aria-valuetext', '48.8 of 100, target 65');
  });
});

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { href } from '../routes/router.ts';

interface State {
  error: Error | null;
}

/** Catches rendering errors so one broken screen never blanks the whole app. */
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: (error: Error, reset: () => void) => ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Civis screen error', error, info.componentStack);
  }

  private reset = () => this.setState({ error: null });

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (this.props.fallback) return this.props.fallback(error, this.reset);
    return (
      <main tabIndex={-1} className="grid min-h-full place-items-center p-6 outline-none">
        <div className="panel max-w-md p-6">
          <h1 className="text-xl font-semibold">This screen could not be shown</h1>
          <p className="mt-2 text-sm text-muted">Your game is still safe in memory. Try again, or go back to the start.</p>
          <p className="mt-3 rounded-lg bg-surface-2 p-3 font-mono text-[12px] text-faint">{error.message}</p>
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={this.reset} className="h-11 rounded-[10px] bg-mint px-4 text-sm font-medium text-midnight">
              Try again
            </button>
            <a href={href('/')} className="inline-flex h-11 items-center rounded-[10px] border border-line-strong px-4 text-sm">
              Home
            </a>
          </div>
        </div>
      </main>
    );
  }
}

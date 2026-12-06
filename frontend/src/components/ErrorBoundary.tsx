import { Component, type ErrorInfo, type ReactNode } from 'react';

type State = { error?: Error };

/** Last line of defence: a render crash shows a readable message instead of a black screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto mt-24 max-w-lg rounded-card border border-line bg-bg1 p-6 text-center" role="alert">
        <h1 className="font-display text-xl font-semibold">Something broke on this screen</h1>
        <p className="mt-2 text-sm text-text1">
          {this.state.error.message}. If your browser is translating the page, turn translation off for this site and reload.
        </p>
        <button className="btn-primary mt-4 rounded-btn bg-brand px-4 py-2 text-sm font-semibold text-white" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );
  }
}

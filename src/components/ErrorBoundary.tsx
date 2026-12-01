import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected application error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string };
        if (parsed?.error) {
          displayMsg = `Cloud sync error (${parsed.operationType || 'read'}): ${parsed.error}`;
        }
      } catch {
        // Not a JSON FirestoreErrorInfo string
      }

      return (
        <div className="min-h-dvh w-screen bg-[#06130b] text-[#f2f7f3] flex items-center justify-center p-6">
          <div className="w-full max-w-md rounded-2xl border border-[#ef4444]/60 bg-[#0b2013] p-6 text-center space-y-4 shadow-2xl">
            <AlertTriangle className="w-10 h-10 text-[#f6d66a] mx-auto" />
            <h2 className="font-display text-2xl font-bold text-white">
              Session Interrupted
            </h2>
            <p className="text-xs text-[#cde4d4] break-words">{displayMsg}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-5 py-2 rounded-lg bg-[#3dc46c] hover:bg-[#4bd47a] text-[#041209] text-sm font-bold"
            >
              <RotateCcw className="w-4 h-4" />
              Reload Malachi Rugby
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Ett oväntat fel uppstod i MKK.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('MKK UI ErrorBoundary:', error, errorInfo);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: '' });
  };

  public render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; operationType?: string; path?: string };
        if (parsed?.error) {
          friendlyMessage = `Databasfel (${parsed.operationType ?? 'åtgärd'} på ${parsed.path ?? 'resurs'}): ${parsed.error}`;
        }
      } catch {
        // Plain error text
      }

      return (
        <div className="min-h-dvh flex items-center justify-center p-6 bg-[#050914] text-slate-50">
          <div className="w-full max-w-md rounded-2xl bg-[#0b1326] border border-slate-800 p-6 space-y-4">
            <div className="flex items-center gap-3 text-sky-400">
              <ShieldAlert className="w-6 h-6 shrink-0" />
              <h1 className="text-lg font-semibold font-display">Något gick fel</h1>
            </div>
            <p className="text-sm text-slate-300 leading-relaxed break-words">{friendlyMessage}</p>
            <button
              type="button"
              onClick={this.handleReload}
              className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Försök igen
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

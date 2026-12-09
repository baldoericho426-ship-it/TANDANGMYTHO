import { Component, type ErrorInfo, type ReactNode } from 'react';

interface AppErrorBoundaryProps {
  children: ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  public state: AppErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error interrupted the 3D park viewport.',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Tandang Mythos render boundary caught an error:', error, info);
  }

  private handleRetryLite = () => {
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('startup', 'lite');
      window.location.href = url.toString();
    } catch {
      window.location.reload();
    }
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-b from-[#1A0D18] via-[#131325] to-[#0E1524] p-6 text-[#FAF3E3]">
        <div className="panel-surface w-full max-w-md rounded-xl p-7 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[#D4AF37]/45 bg-[#2E1320]">
            <svg
              className="h-6 w-6 text-[#D4AF37]"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
            >
              <circle cx="8" cy="12" r="3.4" />
              <path d="M11.4 12H20.5M17.8 12v3M15 12v2.1" strokeLinecap="round" />
            </svg>
          </div>
          <h1 className="font-myth text-lg font-semibold tracking-[0.14em] text-[#FAF3E3]">
            TANDANG MYTHOS
          </h1>
          <p className="mt-1 text-xs text-[#C6B7A9]">San Pedro, Laguna · 3D Viewport Recovery</p>

          <p className="mt-5 text-sm leading-relaxed text-[#FAF3E3]/90">{this.state.message}</p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={this.handleRetryLite}
              className="h-10 cursor-pointer rounded-lg bg-[#D4AF37] px-4 text-xs font-semibold text-[#240A10] transition-colors hover:bg-[#F2D28B] whitespace-nowrap"
            >
              Retry Lighter Startup
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="h-10 cursor-pointer rounded-lg border border-[#D4AF37]/40 bg-[#2E1320]/80 px-4 text-xs font-medium text-[#FAF3E3] transition-colors hover:border-[#F2D28B] hover:text-[#F2D28B] whitespace-nowrap"
            >
              Reload Page
            </button>
          </div>
        </div>
      </div>
    );
  }
}

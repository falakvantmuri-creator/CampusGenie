import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from './Button';

export interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Intentionally avoid exposing stack traces or sensitive details in UI.
  }

  private handleReset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="grid min-h-screen place-items-center bg-soft-lavender p-6 text-dark-plum"
        >
          <div className="max-w-md rounded-[22px] border border-[rgba(75,32,107,0.14)] bg-white p-8 text-center shadow-[0_18px_45px_rgba(50,17,61,0.10)]">
            <h1 className="font-display text-[26px] font-bold text-luxury-purple">
              Something went wrong
            </h1>
            <p className="mt-2 text-[12px] leading-relaxed text-[rgba(50,17,61,0.72)]">
              An unexpected display issue occurred. Please reload this view to
              continue using CampusGenie.
            </p>
            <Button
              variant="primary"
              className="mt-6"
              onClick={this.handleReset}
            >
              Try again
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

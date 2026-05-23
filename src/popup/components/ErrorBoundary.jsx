import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    // Update state so the next render will show the fallback UI.
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    // You can also log the error to an error reporting service here
    console.error('[StreamGrab] UI Crash:', error, errorInfo);
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex flex-col items-center justify-center min-h-screen bg-surface-900 text-gray-100 p-6 animate-fade-in text-center">
          <div className="w-16 h-16 rounded-2xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center mb-5">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-rose-400">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="8" x2="12" y2="12"></line>
              <line x1="12" y1="16" x2="12.01" y2="16"></line>
            </svg>
          </div>
          <h2 className="text-lg font-bold text-gray-100 mb-2">Extension UI Crashed</h2>
          <p className="text-sm text-gray-400 max-w-xs mb-6">
            An unexpected error occurred in the React renderer. Ensure you have loaded the <code className="bg-surface-800 px-1 py-0.5 rounded text-gray-300">dist</code> folder unpacked.
          </p>
          <div className="bg-surface-800/80 border border-white/[0.04] rounded-lg p-3 w-full text-left overflow-auto max-h-48 text-xs text-rose-300 font-mono">
            {this.state.error && this.state.error.toString()}
            <br />
            {this.state.errorInfo && this.state.errorInfo.componentStack}
          </div>
          <button
            className="mt-6 btn-neon w-full py-2"
            onClick={() => window.location.reload()}
          >
            Reload Extension UI
          </button>
        </div>
      );
    }

    return this.props.children; 
  }
}

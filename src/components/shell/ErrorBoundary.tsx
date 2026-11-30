import { Component, type ReactNode } from "react";

/**
 * Around each panel's body. A panel that cannot be drawn says so in its own place, and
 * the rest of the page is drawn as usual.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    return this.state.failed ? (
      <p className="source-error">could not draw this panel</p>
    ) : (
      this.props.children
    );
  }
}

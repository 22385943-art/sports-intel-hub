import { Component, type ErrorInfo, type ReactNode } from "react";
import { TriangleAlert } from "lucide-react";
import { EmptyState, RetryButton } from "./States";

/** Si una página falla al dibujarse, se avisa ahí mismo y el resto de la web sigue funcionando. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error("[Página]", error, info.componentStack); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <EmptyState icon={TriangleAlert} title="This page could not be displayed" className="my-16">
        <p>Something went wrong while drawing it. The rest of the site still works.</p>
        <RetryButton>Reload page</RetryButton>
      </EmptyState>
    );
  }
}

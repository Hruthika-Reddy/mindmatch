import { Component, type ReactNode } from 'react';
import { Button, Empty } from './ui';

/** Shows a message in place of a page that broke, so the rest of the app keeps working */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });

  render() {
    if (!this.state.failed) return this.props.children;
    return <Empty title="This page hit a problem" action={<Button onClick={() => window.location.reload()}>Reload</Button>}>
      Nothing you saved is lost. Reload to try again, or open another page.</Empty>;
  }
}

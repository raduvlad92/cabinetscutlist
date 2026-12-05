import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = { label: string; children: ReactNode; resetKey?: unknown }
type State = { failed: boolean }

/** Keeps a fault in one panel from blanking the whole app, and lets the panel try again. */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }
  static getDerivedStateFromError(): State {
    return { failed: true }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(this.props.label + ' could not be shown', error, info.componentStack)
  }
  componentDidUpdate(previous: Props) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="panel-fault" role="alert">
        <strong>{this.props.label} could not be shown.</strong>
        <p>Your project is safe. Change a value or try again.</p>
        <button type="button" className="button" onClick={() => this.setState({ failed: false })}>
          Try again
        </button>
      </div>
    )
  }
}

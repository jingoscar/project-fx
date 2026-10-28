import React from 'react';
import { View } from 'react-native';
import { report, subscribeIssues, toIssue, type Issue } from '../errors';
import { Button, Hero, Orbit, Page, T, useTheme } from '../ui';

function Fallback({ issue, onRetry }: { issue: Issue; onRetry: () => void }) {
  const { s } = useTheme();
  return <View style={{ flex: 1 }} testID="error-fallback">
    <Page>
      <T style={[s.label, { marginTop: 8 }]}>PocketFX</T>
      <Hero><Orbit height={150} /><T style={[s.title, s.white]}>That didn{'\u2019'}t{'\n'}go to plan.</T></Hero>
      <T accessibilityRole="alert" style={s.muted}>PocketFX hit a snag, and your saved trips and expenses stay on this device. Reload to carry on.</T>
      <Button title="Reload PocketFX" icon="arrow.clockwise" onPress={onRetry} />
      <T style={[s.muted, { textAlign: 'center', fontSize: 12 }]}>Reference {issue.code}</T>
    </Page>
  </View>;
}

interface State { issue: Issue | null; attempt: number }
export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { issue: null, attempt: 0 };
  private unsubscribe?: () => void;
  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { issue: toIssue(error, 'app') ?? toIssue(new Error('Render failure'), 'app') };
  }
  componentDidCatch(error: unknown) { report(error, 'app'); }
  componentDidMount() {
    this.unsubscribe = subscribeIssues((issue, fatal) => { if (fatal) this.setState({ issue }); });
  }
  componentWillUnmount() { this.unsubscribe?.(); }
  private reset = () => this.setState(state => ({ issue: null, attempt: state.attempt + 1 }));
  render() {
    const { issue, attempt } = this.state;
    if (issue) return <Fallback issue={issue} onRetry={this.reset} />;
    return <React.Fragment key={attempt}>{this.props.children}</React.Fragment>;
  }
}

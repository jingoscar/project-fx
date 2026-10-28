import React from 'react';
import { View } from 'react-native';
import { report } from '../errors';

// Particles are decoration: if the effect fails, keep its space empty instead of taking the screen down.
export class Decorative extends React.Component<{ height: number; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) { report(error, 'app'); }
  render() {
    return this.state.failed ? <View style={{ height: this.props.height, width: '100%' }} aria-hidden /> : this.props.children;
  }
}

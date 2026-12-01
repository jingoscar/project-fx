import { requireNativeView } from 'expo';
import { Platform, type NativeSyntheticEvent, type ViewProps } from 'react-native';
import { travelNative } from '../../modules/travel-native';

interface GlobeProps extends ViewProps {
  state: string;
  focus: string;
  interactive: boolean;
  paused: boolean;
  reducedMotion: boolean;
  onCountry?: (event: NativeSyntheticEvent<{ code: string }>) => void;
  onError: (event: NativeSyntheticEvent<{ message: string }>) => void;
}
export const globeAvailable = Platform.OS === 'ios' && travelNative?.globeVersion === 1;
export const GlobeCanvas = globeAvailable ? requireNativeView<GlobeProps>('TravelNative', 'Globe') : null;

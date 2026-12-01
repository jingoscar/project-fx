import { requireNativeView } from 'expo';
import { Platform, type NativeSyntheticEvent, type ViewProps } from 'react-native';
import Animated from 'react-native-reanimated';
import { travelNative } from '../../modules/travel-native';
import { STORY_VERSION } from '../story';

interface StoryCanvasProps extends ViewProps {
  scene: string;
  playing: boolean;
  poster: boolean;
  reducedMotion: boolean;
  onError: (event: NativeSyntheticEvent<{ message: string }>) => void;
}
export const storyAvailable = Platform.OS === 'ios' && travelNative?.storyVersion === STORY_VERSION;
export const StoryCanvas = storyAvailable ? requireNativeView<StoryCanvasProps>('TravelNative') : null;
export const AnimatedStoryCanvas = StoryCanvas ? Animated.createAnimatedComponent(StoryCanvas) : null;

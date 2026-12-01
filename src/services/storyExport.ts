import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import { requireTravelNative } from '../../modules/travel-native';
import { UserError } from '../errors';
import { STORY_VERSION, type StoryScene } from '../story';

export async function shareStory(scene: StoryScene, format: 'mp4' | 'png', reduced: boolean, current: () => boolean) {
  const native = requireTravelNative();
  if (native.storyVersion !== STORY_VERSION || !native.exportStory) throw new UserError('Rebuild the iOS app to enable animated story exports.');
  if (!await Sharing.isAvailableAsync()) throw new UserError('Sharing is not available on this device.');
  const check = () => {
    if (!current()) throw Object.assign(new Error('Story sharing cancelled.'), { code: 'ERR_CANCELED' });
  };
  check();
  const uri = await native.exportStory(JSON.stringify(scene), format, reduced);
  const file = new File(uri);
  try {
    check();
    if (!file.exists) throw new UserError('The story export is missing. Please try again.');
    await Sharing.shareAsync(uri, { mimeType: format === 'mp4' ? 'video/mp4' : 'image/png',
      UTI: format === 'mp4' ? 'public.mpeg-4' : 'public.png', dialogTitle: 'Share your Pouchy story' });
  } finally {
    if (file.exists) file.delete();
  }
}

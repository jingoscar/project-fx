import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

// Trip photos stay on this device; records keep only the file name because the app's container path changes on updates.
const folder = () => new Directory(Paths.document, 'backgrounds');
export const backgroundsSupported = Platform.OS !== 'web';

export function backgroundUri(name: string | undefined) {
  return backgroundsSupported && name ? new File(folder(), name).uri : undefined;
}
export async function pickBackground() {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [16, 10], quality: 0.8 });
  return result.canceled ? null : result.assets[0]?.uri ?? null;
}
export async function keepBackground(tripId: string, picked: string) {
  const ext = picked.split('.').pop()?.toLowerCase();
  const name = `${tripId}-${Date.now()}.${ext && /^(jpe?g|png|heic)$/.test(ext) ? ext : 'jpg'}`;
  folder().create({ idempotent: true, intermediates: true });
  await new File(picked).copy(new File(folder(), name));
  return name;
}
export function dropBackground(name: string | undefined) {
  if (!backgroundsSupported || !name) return;
  const file = new File(folder(), name);
  if (file.exists) file.delete();
}
export function dropAllBackgrounds() {
  if (backgroundsSupported && folder().exists) folder().delete();
}

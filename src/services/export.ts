import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { UserError } from '../errors';

export async function shareTextFile(name: string, contents: string, type: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([contents], { type }));
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = name; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  if (!await Sharing.isAvailableAsync()) throw new UserError('Sharing is not available on this device.');
  const file = new File(Paths.cache, name);
  try {
    file.write(contents);
    await Sharing.shareAsync(file.uri, { mimeType: type });
  } finally {
    if (file.exists) file.delete();
  }
}

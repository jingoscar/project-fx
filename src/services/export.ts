import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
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

// A4 at 72 PPI. Web hands the HTML to the browser's print dialog, which offers "Save as PDF".
export async function sharePdf(name: string, html: string) {
  if (Platform.OS === 'web') return Print.printAsync({ html });
  if (!await Sharing.isAvailableAsync()) throw new UserError('Sharing is not available on this device.');
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  const printed = new File(uri);
  const file = new File(Paths.cache, name);
  try {
    if (file.exists) file.delete();
    await printed.move(file);
    await Sharing.shareAsync(printed.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  } finally {
    if (printed.exists) printed.delete();
  }
}

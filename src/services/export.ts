import { Directory, File, Paths } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { UserError } from '../errors';

export async function shareTextFile(name: string, contents: string, type: string) {
  if (!await Sharing.isAvailableAsync()) throw new UserError('Sharing is not available on this device.');
  const folder = new Directory(Paths.cache, `export-${randomUUID()}`);
  folder.create();
  const file = new File(folder, name);
  try {
    file.write(contents);
    await Sharing.shareAsync(file.uri, { mimeType: type });
  } finally {
    folder.delete();
  }
}

// A4 at 72 PPI.
export async function sharePdf(name: string, html: string) {
  if (!await Sharing.isAvailableAsync()) throw new UserError('Sharing is not available on this device.');
  const { uri } = await Print.printToFileAsync({ html, width: 595, height: 842 });
  const printed = new File(uri);
  const folder = new Directory(Paths.cache, `export-${randomUUID()}`);
  folder.create();
  const file = new File(folder, name);
  try {
    await printed.move(file);
    await Sharing.shareAsync(printed.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  } finally {
    if (printed.exists) printed.delete();
    folder.delete();
  }
}

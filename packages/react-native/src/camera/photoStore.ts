import { NitroModules } from 'react-native-nitro-modules';
import type { TinyAeroNerOcr } from '../TinyAeroNerOcr.nitro';

let native: TinyAeroNerOcr | undefined;

/** The native camera folder: the only place photos are written and deleted. */
export function photoStore(): TinyAeroNerOcr {
  native ??= NitroModules.createHybridObject<TinyAeroNerOcr>('TinyAeroNerOcr');
  return native;
}

/**
 * Deletes `DocumentCamera` photos the app no longer needs. Other files are ignored.
 * Photos left over are removed at the next app start.
 */
export function deleteDocumentPhotos(uris: readonly string[]): void {
  if (uris.length > 0) photoStore().deleteCameraPhotos([...uris]);
}

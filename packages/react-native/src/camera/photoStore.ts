import { NitroModules } from 'react-native-nitro-modules';
import type { TinyAeroNerOcr } from '../TinyAeroNerOcr.nitro';

let native: TinyAeroNerOcr | undefined;

/** The native camera folder: the only place photos are written and deleted. */
export function photoStore(): TinyAeroNerOcr {
  native ??= NitroModules.createHybridObject<TinyAeroNerOcr>('TinyAeroNerOcr');
  return native;
}

// Photos live for one app run. This removes what a killed app left behind.
try {
  photoStore().clearCameraPhotos();
} catch {
  // Not linked: taking a photo reports the failure.
}

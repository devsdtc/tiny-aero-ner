import type { Image as NativeImage } from 'react-native-nitro-image';

/** A photo taken by (or given to) `DocumentCamera`. */
export interface DocumentPhoto {
  /**
   * Local file URI, ready for `scanDocument` / `scanDocuments`. The file is in
   * the cache and is deleted at the next app start: copy it to keep it longer.
   */
  readonly uri: string;
  readonly width?: number;
  readonly height?: number;
}

/** A code such as `vi`, `en` or `en-US`: the app's own language setting. */
export type DocumentCameraLanguage = 'vi' | 'en' | (string & {});

/** Texts of the camera screen. */
export interface DocumentCameraLabels {
  readonly submit: string;
  readonly hint: string;
  readonly retakeHint: string;
  readonly pickTitle: string;
  readonly pickHint: string;
  readonly retakeTitle: (position: number) => string;
  readonly captureFailed: string;
  readonly cameraFailed: string;
  readonly noPermission: string;
  readonly noCamera: string;
  readonly discardTitle: string;
  readonly discardMessage: string;
  readonly discardCancel: string;
  readonly discardConfirm: string;
  readonly back: string;
  readonly shoot: string;
  readonly closePhoto: string;
  readonly photo: (position: number) => string;
  readonly deletePhoto: (position: number) => string;
}

/** A photo in the list. Internal to the camera screen. */
export interface StripPhoto {
  readonly id: string;
  /** Missing while the shot is still being cropped and saved. */
  readonly uri?: string;
  /** In-memory preview shown until the file is ready. */
  readonly thumb?: NativeImage;
  readonly width?: number;
  readonly height?: number;
}

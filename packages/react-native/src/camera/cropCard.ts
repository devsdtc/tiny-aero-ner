import { Platform } from 'react-native';
import type { Image } from 'react-native-nitro-image';
import type { Photo } from 'react-native-vision-camera';

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** Loose crop: this share of the frame width is kept on every side. */
const MARGIN = 0.1;

/** Card frame on screen → pixels of the upright image (preview is `cover`). */
function frameInImage(frame: Rect, view: Size, image: Size) {
  const scale = Math.max(view.width / image.width, view.height / image.height);
  const left = (view.width - image.width * scale) / 2;
  const top = (view.height - image.height * scale) / 2;
  const pad = frame.width * MARGIN;
  const x = (n: number) =>
    Math.round(Math.min(image.width, Math.max(0, (n - left) / scale)));
  const y = (n: number) =>
    Math.round(Math.min(image.height, Math.max(0, (n - top) / scale)));
  return [
    x(frame.x - pad),
    y(frame.y - pad),
    x(frame.x + frame.width + pad),
    y(frame.y + frame.height + pad),
  ] as const;
}

/**
 * Returns the card area of `image`, or `null` when the image is not turned the
 * same way as the screen: keeping the whole photo beats cutting the card.
 */
export async function cropToFrame(
  image: Image,
  frame: Rect,
  view: Size
): Promise<Image | null> {
  // iOS crop() ignores the orientation flag; resize() redraws the image upright.
  const upright =
    Platform.OS === 'ios'
      ? await image.resizeAsync(image.width, image.height)
      : image;
  try {
    if (upright.width > upright.height !== view.width > view.height)
      return null;
    return await upright.cropAsync(...frameInImage(frame, view, upright));
  } finally {
    // Native bitmaps are large: free them now rather than at the next GC.
    if (upright !== image) upright.dispose();
  }
}

/** Crops the captured photo to the card and writes it to `path` as JPEG. */
export async function saveCard(
  photo: Photo,
  frame: Rect,
  view: Size,
  path: string
) {
  let full: Image | undefined;
  let card: Image | null = null;
  try {
    full = await photo.toImageAsync();
    card = await cropToFrame(full, frame, view);
    if (!card) {
      await photo.saveToFileAsync(path);
      return { width: full.width, height: full.height };
    }
    // Quality is 0-100 here, but 0-1 in usePhotoOutput().
    await card.saveToFileAsync(path, 'jpg', 92);
    return { width: card.width, height: card.height };
  } finally {
    card?.dispose();
    full?.dispose();
    photo.dispose();
  }
}

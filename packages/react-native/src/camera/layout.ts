import { PHOTO_STRIP_HEIGHT } from './PhotoThumb';
import type { Rect, Size } from './cropCard';

/**
 * Passport data page (ID-3, 125 × 88 mm). A CCCD (85.6 × 53.98 mm) is wider
 * than this, so both fit the same frame.
 */
const FRAME_RATIO = 125 / 88;

export const CONTROLS_HEIGHT = 110;

/** Where the document frame and the photo list go on a screen of `size`. */
export function getCameraLayout(
  size: Size,
  insets: { readonly top: number; readonly bottom: number }
) {
  const width = Math.min(size.width - 40, 440);
  const height = width / FRAME_RATIO;
  const stripBottomTop =
    size.height - insets.bottom - CONTROLS_HEIGHT - PHOTO_STRIP_HEIGHT;
  const frame: Rect = {
    x: (size.width - width) / 2,
    // Centred, but moved up on short screens to leave room for hint and list.
    y: Math.max(
      insets.top + 64,
      Math.min((size.height - height) / 2, stripBottomTop - height - 72)
    ),
    width,
    height,
  };
  return {
    frame,
    stripBottomTop,
    stripCenterTop: (size.height - PHOTO_STRIP_HEIGHT) / 2,
  };
}

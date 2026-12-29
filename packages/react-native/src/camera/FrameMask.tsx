import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { Rect } from './cropCard';

const DIM_SPREAD = 2000;
const FRAME_RADIUS = 16;

/** Dims everything except the document frame. */
export function FrameMask(props: {
  readonly frame: Rect;
  readonly outlined: boolean;
  readonly loading: boolean;
}) {
  const { x, y, width, height } = props.frame;
  return (
    <>
      {/* One thick rounded border leaves a rounded hole in the middle. */}
      <View
        pointerEvents="none"
        style={[
          styles.dim,
          {
            left: x - DIM_SPREAD,
            top: y - DIM_SPREAD,
            width: width + DIM_SPREAD * 2,
            height: height + DIM_SPREAD * 2,
          },
        ]}
      />
      {props.outlined ? (
        <View
          pointerEvents="none"
          style={[styles.frame, { left: x, top: y, width, height }]}
        />
      ) : null}
      {props.loading ? (
        <ActivityIndicator
          color="#FFFFFF"
          style={[styles.loading, { top: y + height / 2 - 10 }]}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  dim: {
    position: 'absolute',
    borderWidth: DIM_SPREAD,
    borderRadius: DIM_SPREAD + FRAME_RADIUS,
    borderColor: 'rgba(0,0,0,0.62)',
    // Required for speed: without clipping, iOS paints this huge border into a
    // bitmap on the main thread, which blocks the screen for about 0.8 s.
    overflow: 'hidden',
  },
  frame: {
    position: 'absolute',
    borderRadius: FRAME_RADIUS,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  loading: { position: 'absolute', alignSelf: 'center' },
});

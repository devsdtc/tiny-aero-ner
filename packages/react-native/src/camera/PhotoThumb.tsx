import { useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { NativeNitroImage } from 'react-native-nitro-image';
import type { DocumentCameraLabels, StripPhoto } from './types';

export const THUMB_WIDTH = 92;
export const THUMB_HEIGHT = 64;
export const THUMB_GAP = 12;
export const PHOTO_STRIP_HEIGHT = THUMB_HEIGHT + 40;

const DRAG_SCALE = 1.12;
const MOVE_MS = 180;

/** One photo of the list, with its number and delete button. */
export function PhotoThumb(props: {
  readonly photo: StripPhoto;
  readonly position: number;
  readonly x: number;
  readonly dragging: boolean;
  /** Border colour when this is the selected photo. */
  readonly selectedColor?: string;
  readonly labels: Pick<DocumentCameraLabels, 'photo' | 'deletePhoto'>;
  readonly onPress: () => void;
  readonly onLongPress: () => void;
  readonly onPressOut: () => void;
  readonly onDelete: () => void;
}) {
  const { uri, thumb } = props.photo;
  return (
    <Slot x={props.x} dragging={props.dragging}>
      <Pressable
        accessibilityLabel={props.labels.photo(props.position)}
        delayLongPress={220}
        onPress={props.onPress}
        onLongPress={props.onLongPress}
        onPressOut={props.onPressOut}
        style={[
          styles.thumb,
          props.selectedColor !== undefined && [
            styles.thumbSelected,
            { borderColor: props.selectedColor },
          ],
        ]}
      >
        {thumb ? (
          <NativeNitroImage
            image={thumb}
            resizeMode="cover"
            style={styles.image}
          />
        ) : uri ? (
          <Image source={{ uri }} style={styles.image} />
        ) : (
          <ActivityIndicator color="#FFFFFF" style={styles.image} />
        )}
        <Text style={styles.index}>{props.position}</Text>
      </Pressable>
      <Pressable
        accessibilityLabel={props.labels.deletePhoto(props.position)}
        hitSlop={10}
        onPress={props.onDelete}
        style={styles.trash}
      >
        {/* Drawn with views: the emoji cannot be tinted white. */}
        <View style={styles.binHandle} />
        <View style={styles.binLid} />
        <View style={styles.binBody} />
      </Pressable>
    </Slot>
  );
}

/** Slides to `x`; grows and sticks to the finger while dragged. */
function Slot(props: {
  readonly x: number;
  readonly dragging: boolean;
  readonly children: ReactNode;
}) {
  const { x, dragging } = props;
  const [position] = useState(() => new Animated.Value(x));
  const [scale] = useState(() => new Animated.Value(1));

  // JS driver throughout: it keeps the touch targets where the photos are.
  useEffect(() => {
    if (dragging) {
      position.setValue(x);
      return;
    }
    Animated.timing(position, {
      toValue: x,
      duration: MOVE_MS,
      useNativeDriver: false,
    }).start();
  }, [position, x, dragging]);

  useEffect(() => {
    Animated.spring(scale, {
      toValue: dragging ? DRAG_SCALE : 1,
      friction: 6,
      tension: 120,
      useNativeDriver: false,
    }).start();
  }, [scale, dragging]);

  return (
    <Animated.View
      style={[
        styles.slot,
        { transform: [{ translateX: position }, { scale }] },
        dragging && styles.dragging,
      ]}
    >
      {props.children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  slot: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: THUMB_WIDTH,
    height: THUMB_HEIGHT,
  },
  dragging: { zIndex: 1, opacity: 0.95 },
  thumb: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.5)',
    overflow: 'hidden',
    backgroundColor: '#1D2939',
  },
  thumbSelected: { borderWidth: 3 },
  image: { flex: 1 },
  index: {
    position: 'absolute',
    left: 4,
    bottom: 3,
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 5,
    borderRadius: 6,
    overflow: 'hidden',
  },
  trash: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(16,24,40,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  binHandle: {
    width: 4,
    height: 2,
    borderTopLeftRadius: 1,
    borderTopRightRadius: 1,
    backgroundColor: '#FFFFFF',
  },
  binLid: {
    width: 10,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: '#FFFFFF',
    marginBottom: 1,
  },
  binBody: {
    width: 8,
    height: 8,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    backgroundColor: '#FFFFFF',
  },
});

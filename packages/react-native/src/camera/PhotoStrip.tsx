import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import {
  PHOTO_STRIP_HEIGHT,
  PhotoThumb,
  THUMB_GAP,
  THUMB_HEIGHT,
  THUMB_WIDTH,
} from './PhotoThumb';
import type { DocumentCameraLabels, StripPhoto } from './types';

const SLOT = THUMB_WIDTH + THUMB_GAP;
const MOVE_MS = 180;

interface Drag {
  readonly from: number;
  readonly to: number;
  readonly dx: number;
}

/**
 * Horizontal thumbnail list: tap to select, long-press and drag to reorder,
 * trash button to delete.
 */
export function PhotoStrip(props: {
  readonly photos: readonly StripPhoto[];
  readonly selectedId: string | null;
  readonly primaryColor: string;
  readonly labels: Pick<DocumentCameraLabels, 'photo' | 'deletePhoto'>;
  /** Scale applied by the parent, to keep the dragged item under the finger. */
  readonly scale: number;
  readonly onSelect: (id: string) => void;
  readonly onDelete: (id: string) => void;
  readonly onReorder: (from: number, to: number) => void;
}) {
  const [drag, setDrag] = useState<Drag | null>(null);
  // The PanResponder is created once, so it reads everything through refs.
  const dragRef = useRef<Drag | null>(null);
  const panActiveRef = useRef(false);
  const latest = useRef(props);
  latest.current = props;

  const updateDrag = (next: Drag | null) => {
    dragRef.current = next;
    setDrag(next);
  };

  const finishDrag = () => {
    const current = dragRef.current;
    panActiveRef.current = false;
    updateDrag(null);
    if (current && current.from !== current.to) {
      latest.current.onReorder(current.from, current.to);
    }
  };

  const [pan] = useState(() =>
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: () => dragRef.current !== null,
      onPanResponderGrant: () => {
        panActiveRef.current = true;
      },
      onPanResponderMove: (_, gesture) => {
        const current = dragRef.current;
        if (!current) return;
        const dx = gesture.dx / latest.current.scale;
        const last = latest.current.photos.length - 1;
        const to = Math.max(
          0,
          Math.min(last, current.from + Math.round(dx / SLOT))
        );
        updateDrag({ from: current.from, to, dx });
      },
      onPanResponderRelease: finishDrag,
      onPanResponderTerminate: finishDrag,
      onPanResponderTerminationRequest: () => false,
    })
  );

  /** Where each slot belongs: under the finger, or making room for it. */
  const xFor = (index: number): number => {
    const x = index * SLOT;
    if (!drag) return x;
    if (index === drag.from) return x + drag.dx;
    if (index > drag.from && index <= drag.to) return x - SLOT;
    if (index < drag.from && index >= drag.to) return x + SLOT;
    return x;
  };

  const trackWidth = Math.max(0, props.photos.length * SLOT - THUMB_GAP);
  const [track] = useState(() => new Animated.Value(trackWidth));
  useEffect(() => {
    // Animated, so the centred list glides when a photo is added or removed.
    Animated.timing(track, {
      toValue: trackWidth,
      duration: MOVE_MS,
      useNativeDriver: false,
    }).start();
  }, [track, trackWidth]);

  return (
    <View {...pan.panHandlers}>
      <ScrollView
        horizontal
        scrollEnabled={drag === null}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
      >
        <Animated.View style={[styles.track, { width: track }]}>
          {props.photos.map((photo, index) => (
            <PhotoThumb
              key={photo.id}
              photo={photo}
              position={index + 1}
              x={xFor(index)}
              dragging={drag?.from === index}
              selectedColor={
                props.selectedId === photo.id ? props.primaryColor : undefined
              }
              labels={props.labels}
              onPress={() => props.onSelect(photo.id)}
              onLongPress={() => updateDrag({ from: index, to: index, dx: 0 })}
              onPressOut={() => {
                // Long press released without moving: nothing to reorder.
                if (!panActiveRef.current) updateDrag(null);
              }}
              onDelete={() => props.onDelete(photo.id)}
            />
          ))}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    height: PHOTO_STRIP_HEIGHT,
    paddingHorizontal: THUMB_GAP,
  },
  track: { height: THUMB_HEIGHT },
});

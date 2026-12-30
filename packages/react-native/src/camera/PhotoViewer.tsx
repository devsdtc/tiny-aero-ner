import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { RoundButton } from './RoundButton';
import type { StripPhoto } from './types';

/** One photo, full screen, over the camera screen. */
export function PhotoViewer(props: {
  readonly photo: StripPhoto;
  readonly closeLabel: string;
  readonly top: number;
  readonly onClose: () => void;
}) {
  const uri = props.photo.uri ?? props.photo.thumbUri;
  return (
    <View style={styles.viewer}>
      {uri ? (
        <Image
          source={{ uri }}
          fadeDuration={0}
          resizeMode="contain"
          style={styles.image}
        />
      ) : (
        <ActivityIndicator color="#FFFFFF" style={styles.image} />
      )}
      <RoundButton
        label={props.closeLabel}
        onPress={props.onClose}
        style={[styles.close, { top: props.top }]}
      >
        <Text style={styles.closeIcon}>✕</Text>
      </RoundButton>
    </View>
  );
}

const styles = StyleSheet.create({
  viewer: { ...StyleSheet.absoluteFill, backgroundColor: '#000000' },
  image: { flex: 1 },
  close: { position: 'absolute', right: 12 },
  closeIcon: { color: '#FFFFFF', fontSize: 18 },
});

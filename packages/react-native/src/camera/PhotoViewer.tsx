import { ActivityIndicator, Image, StyleSheet, Text, View } from 'react-native';
import { NativeNitroImage } from 'react-native-nitro-image';
import { RoundButton } from './RoundButton';
import type { StripPhoto } from './types';

/** One photo, full screen, over the camera screen. */
export function PhotoViewer(props: {
  readonly photo: StripPhoto;
  readonly closeLabel: string;
  readonly top: number;
  readonly onClose: () => void;
}) {
  const { uri, thumb } = props.photo;
  return (
    <View style={styles.viewer}>
      {uri ? (
        <Image source={{ uri }} resizeMode="contain" style={styles.image} />
      ) : thumb ? (
        <NativeNitroImage
          image={thumb}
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

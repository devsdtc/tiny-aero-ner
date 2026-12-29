import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Linking,
  Modal,
  Pressable,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useCameraDevice,
  useCameraPermission,
  type CameraPhotoOutput,
} from 'react-native-vision-camera';
import { CameraLayer } from './CameraLayer';
import { FrameMask } from './FrameMask';
import { getLabels } from './labels';
import { CONTROLS_HEIGHT, getCameraLayout } from './layout';
import { PhotoStrip } from './PhotoStrip';
import { PhotoViewer } from './PhotoViewer';
import { ROUND_BUTTON_SIZE, RoundButton } from './RoundButton';
import type {
  DocumentCameraLabels,
  DocumentCameraLanguage,
  DocumentPhoto,
} from './types';
import { useShots } from './useShots';

const STRIP_WIDTH_RATIO = 0.8;
const CENTERED_SCALE = 1 / STRIP_WIDTH_RATIO;

export interface DocumentCameraProps {
  /** `retake` opens with the list in the middle, to replace one photo. */
  readonly mode?: 'capture' | 'retake';
  /** Photos already taken, usually the ones from the last `onSubmit`. */
  readonly initialPhotos?: readonly DocumentPhoto[];
  /** The user left without submitting: unmount the component. */
  readonly onClose: () => void;
  /** All photos in list order, cropped and saved: unmount the component. */
  readonly onSubmit: (photos: DocumentPhoto[]) => void;
  /** Submit button and selected photo. */
  readonly primaryColor?: string;
  /** Built-in Vietnamese (default) or English texts. */
  readonly language?: DocumentCameraLanguage;
  /** Replaces single texts of the chosen language. */
  readonly labels?: Partial<DocumentCameraLabels>;
}

/**
 * Full-screen document camera: card frame, thumbnail list, crop and retake.
 * Mount it to open it. The app must have a `SafeAreaProvider` and the camera
 * permission entries in `Info.plist` / `AndroidManifest.xml`.
 */
export function DocumentCamera(props: DocumentCameraProps) {
  const { mode = 'capture', onClose, onSubmit } = props;
  const primaryColor = props.primaryColor ?? '#1570EF';
  const labels = { ...getLabels(props.language), ...props.labels };
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [size, setSize] = useState({
    width: window.width,
    height: window.height,
  });
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const {
    photos,
    replacingId,
    setReplacingId,
    capturing,
    submitting,
    changed,
    shoot,
    submit,
    reorder,
    remove,
  } = useShots(props.initialPhotos ?? [], () => setError(labels.captureFailed));

  const device = useCameraDevice('back');
  const { hasPermission, canRequestPermission, requestPermission } =
    useCameraPermission();
  // The screen is shown first, then the camera is started (see `onShow`).
  const [shown, setShown] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [photoOutput, setPhotoOutput] = useState<CameraPhotoOutput | null>(
    null
  );

  useEffect(() => {
    if (canRequestPermission) requestPermission();
  }, [canRequestPermission, requestPermission]);

  const replacingIndex = photos.findIndex((p) => p.id === replacingId);
  const centered = mode === 'retake' && photos.length > 0 && replacingIndex < 0;

  const [position] = useState(() => new Animated.Value(centered ? 1 : 0));
  useEffect(() => {
    Animated.timing(position, {
      toValue: centered ? 1 : 0,
      duration: 320,
      // JS driver keeps the touch targets in step with what is on screen.
      useNativeDriver: false,
    }).start();
  }, [centered, position]);

  const { frame, stripBottomTop, stripCenterTop } = getCameraLayout(
    size,
    insets
  );
  const canShoot =
    !centered &&
    !capturing &&
    !submitting &&
    hasPermission &&
    photoOutput !== null;

  const handleShoot = () => {
    if (!canShoot || !photoOutput) return;
    setError('');
    shoot(photoOutput, frame, size);
  };

  const handleSubmit = async () => {
    const result = await submit();
    if (result) onSubmit(result);
  };

  const viewing = photos.find((p) => p.id === viewingId);

  // Retake mode: the first tap picks the photo, tapping it again opens it.
  const handlePhotoPress = (id: string) => {
    if (mode === 'retake' && id !== replacingId) setReplacingId(id);
    else setViewingId(id);
  };

  const handleBack = () => {
    if (viewing) {
      setViewingId(null);
      return;
    }
    if (!changed) {
      onClose();
      return;
    }
    Alert.alert(labels.discardTitle, labels.discardMessage, [
      { text: labels.discardCancel, style: 'cancel' },
      { text: labels.discardConfirm, style: 'destructive', onPress: onClose },
    ]);
  };

  let title = '';
  let hint = labels.hint;
  if (centered) {
    title = labels.pickTitle;
    hint = labels.pickHint;
  } else if (replacingIndex >= 0) {
    title = labels.retakeTitle(replacingIndex + 1);
    hint = labels.retakeHint;
  }

  return (
    <Modal
      visible
      animationType="none"
      // Wait one frame so the screen is painted before the camera is built.
      onShow={() => {
        requestAnimationFrame(() => setShown(true));
      }}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={handleBack}
    >
      <View style={styles.root} onLayout={(e) => setSize(e.nativeEvent.layout)}>
        {shown && device && hasPermission ? (
          <CameraLayer
            device={device}
            onReady={setPhotoOutput}
            onPreviewing={() => setPreviewing(true)}
            onError={() => setError(labels.cameraFailed)}
          />
        ) : null}

        <StatusBar barStyle="light-content" />

        <FrameMask
          frame={frame}
          outlined={!centered}
          loading={!previewing && !centered && hasPermission}
        />
        {centered ? <View pointerEvents="none" style={styles.veil} /> : null}

        <View style={[styles.header, { top: insets.top + 8 }]}>
          <RoundButton label={labels.back} onPress={handleBack}>
            <View style={styles.chevron} />
          </RoundButton>
          <Text style={styles.title}>{title}</Text>
          <View style={styles.backSpacer} />
        </View>

        <View
          pointerEvents="box-none"
          style={[styles.message, { top: frame.y + frame.height + 16 }]}
        >
          {centered ? null : <Text style={styles.hint}>{hint}</Text>}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {!hasPermission && !canRequestPermission ? (
            <Pressable onPress={() => Linking.openSettings()}>
              <Text style={styles.error}>{labels.noPermission}</Text>
            </Pressable>
          ) : null}
          {hasPermission && !device ? (
            <Text style={styles.error}>{labels.noCamera}</Text>
          ) : null}
        </View>

        {centered ? (
          <Text style={[styles.centerHint, { top: stripCenterTop - 44 }]}>
            {hint}
          </Text>
        ) : null}

        {photos.length > 0 ? (
          <Animated.View
            style={[
              styles.strip,
              {
                width: size.width * STRIP_WIDTH_RATIO,
                left: (size.width * (1 - STRIP_WIDTH_RATIO)) / 2,
                top: position.interpolate({
                  inputRange: [0, 1],
                  outputRange: [stripBottomTop, stripCenterTop],
                }),
                transform: [
                  {
                    scale: position.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, CENTERED_SCALE],
                    }),
                  },
                ],
              },
            ]}
          >
            <PhotoStrip
              photos={photos}
              selectedId={replacingId}
              primaryColor={primaryColor}
              labels={labels}
              scale={centered ? CENTERED_SCALE : 1}
              onSelect={handlePhotoPress}
              onDelete={remove}
              onReorder={reorder}
            />
          </Animated.View>
        ) : null}

        <View style={[styles.controls, { bottom: insets.bottom }]}>
          <View style={styles.side} />
          <Pressable
            accessibilityLabel={labels.shoot}
            disabled={!canShoot}
            onPress={handleShoot}
            style={[styles.shutter, !canShoot && styles.disabled]}
          >
            {capturing ? (
              <ActivityIndicator color="#101828" />
            ) : (
              <View style={styles.shutterCore} />
            )}
          </Pressable>
          <View style={styles.side}>
            {photos.length > 0 ? (
              <Pressable
                disabled={capturing || submitting}
                onPress={handleSubmit}
                style={[
                  styles.submit,
                  { backgroundColor: primaryColor },
                  (capturing || submitting) && styles.disabled,
                ]}
              >
                <Text style={styles.submitText}>{labels.submit}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {viewing ? (
          <PhotoViewer
            photo={viewing}
            closeLabel={labels.closePhoto}
            top={insets.top + 8}
            onClose={() => setViewingId(null)}
          />
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000', overflow: 'hidden' },
  veil: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  header: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  // Two borders of a rotated square: centred exactly, unlike a text glyph.
  chevron: {
    width: 11,
    height: 11,
    marginLeft: 4,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    borderColor: '#FFFFFF',
    transform: [{ rotate: '45deg' }],
  },
  backSpacer: { width: ROUND_BUTTON_SIZE },
  title: {
    flex: 1,
    textAlign: 'center',
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  message: { position: 'absolute', left: 24, right: 24, gap: 8 },
  hint: {
    color: '#EAECF0',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
  },
  centerHint: {
    position: 'absolute',
    left: 24,
    right: 24,
    color: '#FFFFFF',
    fontSize: 14,
    textAlign: 'center',
  },
  error: {
    color: '#FDA29B',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  strip: { position: 'absolute' },
  controls: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: CONTROLS_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
  },
  side: { flex: 1, alignItems: 'flex-end', paddingRight: 20 },
  shutter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterCore: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
  },
  submit: {
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  submitText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  disabled: { opacity: 0.35 },
});

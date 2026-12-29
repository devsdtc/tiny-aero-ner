import { useEffect, useMemo } from 'react';
import { Platform, StyleSheet } from 'react-native';
import {
  Camera,
  CommonResolutions,
  usePhotoOutput,
  type CameraDevice,
  type CameraPhotoOutput,
} from 'react-native-vision-camera';

export const SHOT = { flashMode: 'off' } as const;

/**
 * The live preview and its photo output. Kept apart from the screen so that
 * none of this is created until the screen is already visible.
 */
export function CameraLayer(props: {
  readonly device: CameraDevice;
  readonly onReady: (output: CameraPhotoOutput) => void;
  readonly onPreviewing: () => void;
  readonly onError: () => void;
}) {
  const { onReady } = props;
  const photoOutput = usePhotoOutput({
    // Full 12 MP, so the cropped card keeps its detail.
    targetResolution: CommonResolutions.UHD_4_3,
    containerFormat: 'jpeg',
    quality: 0.95,
    // Android's `balanced` already minimises latency.
    qualityPrioritization: Platform.OS === 'ios' ? 'speed' : 'balanced',
    previewImageTargetSize: CommonResolutions.HD_4_3,
  });
  const outputs = useMemo(() => [photoOutput], [photoOutput]);

  useEffect(() => {
    onReady(photoOutput);
  }, [onReady, photoOutput]);

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={props.device}
      outputs={outputs}
      isActive
      // A phone lying flat over a card has no usable device orientation.
      orientationSource="interface"
      onConfigured={() => {
        photoOutput.prepareSettings([SHOT]).catch(() => {});
      }}
      // iOS can miss `onPreviewStarted`, so the session start counts too.
      onStarted={props.onPreviewing}
      onPreviewStarted={props.onPreviewing}
      onError={props.onError}
    />
  );
}

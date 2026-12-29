import type { ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

/** Round translucent button over the camera preview. */
export function RoundButton(props: {
  readonly label: string;
  readonly onPress: () => void;
  readonly style?: StyleProp<ViewStyle>;
  readonly children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityLabel={props.label}
      hitSlop={10}
      onPress={props.onPress}
      style={[styles.button, props.style]}
    >
      {props.children}
    </Pressable>
  );
}

export const ROUND_BUTTON_SIZE = 40;

const styles = StyleSheet.create({
  button: {
    width: ROUND_BUTTON_SIZE,
    height: ROUND_BUTTON_SIZE,
    borderRadius: ROUND_BUTTON_SIZE / 2,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

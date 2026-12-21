// Ovozli yordamchining Gemini (Android) uslubidagi vizual qismlari. Gemini'dagi kabi nur — qattiq gradient
// chiziq emas, balki orqada suzib yuruvchi, kuchli xiralashtirilgan (boxShadow blur) rangli "dog'lar":
// - GlowBlobs: ko'k/binafsha/pushti dog'lar sekin oqadi; `energy` (0..1) oshsa yorqinlashib kattalashadi
// - VoiceFab: tab bar markazidagi oq doira + ✨, orqasida yumshoq nafas oluvchi nur
// - VoiceBars: tinglash/o'ylash ko'rsatkichi
// - MicOrb: pill/panel ichidagi mikrofon tugmasi
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import * as Haptics from "expo-haptics";
import React, { useEffect } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

/** Gemini palitrasi */
export const GEMINI_BLUE = "#4285F4";
export const GEMINI_PURPLE = "#9B72CB";
export const GEMINI_PINK = "#D96570";
export const GEMINI_COLORS = [
  GEMINI_BLUE,
  GEMINI_PURPLE,
  GEMINI_PINK,
  "#7AA7FF",
] as const;

/** Gemini 2.0 "Ask Gemini" pill: chapda pushti -> binafsha -> o'ngda ko'k */
export const GEMINI_BORDER =
  "linear-gradient(90deg, #E84FAE 0%, #9B5CF6 50%, #3B7BFF 100%)";
/** Chegaraga yopishgan qisqa nur (katta xira dog' emas) */
export const geminiGlow = (k = 1) =>
  `-${6 * k}px 0px ${14 * k}px -2px rgba(232,79,174,0.8), ${6 * k}px 0px ${14 * k}px -2px rgba(59,123,255,0.8), 0px 0px ${8 * k}px 0px rgba(155,92,246,0.55)`;

/** Gemini tezligi: Material "emphasized" egri chizig'i */
export const EMPHASIZED = Easing.bezier(0.2, 0, 0, 1);

export type Blob = {
  color: string;
  /** gorizontal markaz, 0..1 */
  x: number;
  y: "top" | "bottom" | "center";
  size: number;
  /** bir tebranish davri, ms */
  dur: number;
  /** gorizontal suzish amplitudasi, px */
  amp: number;
};

function BlobView({
  b,
  energy,
  index,
}: {
  b: Blob;
  energy: SharedValue<number>;
  index: number;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      index * 260,
      withRepeat(
        withTiming(1, { duration: b.dur, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(t);
  }, [b.dur, index, t]);

  const style = useAnimatedStyle(() => ({
    opacity: 0.45 + energy.value * 0.55,
    transform: [
      { translateX: (t.value - 0.5) * b.amp * (1 + energy.value * 0.6) },
      { scale: 0.8 + t.value * 0.25 + energy.value * 0.35 },
    ],
  }));

  const pos: ViewStyle =
    b.y === "center"
      ? { top: "50%", marginTop: -b.size / 2 }
      : b.y === "top"
        ? { top: -b.size * 0.15 }
        : { bottom: -b.size * 0.15 };

  return (
    <Animated.View
      style={[
        {
          position: "absolute",
          left: `${b.x * 100}%`,
          marginLeft: -b.size / 2,
          width: b.size,
          height: b.size,
          borderRadius: b.size / 2,
          backgroundColor: b.color,
          // Kuchli blur — Gemini'dagi yumshoq nur
          boxShadow: `0 0 ${b.size}px ${b.size * 0.6}px ${b.color}`,
        },
        pos,
        style,
      ]}
    />
  );
}

export function GlowBlobs({
  blobs,
  energy,
  style,
}: {
  blobs: Blob[];
  energy: SharedValue<number>;
  style?: ViewStyle;
}) {
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {blobs.map((b, i) => (
        <BlobView key={i} b={b} energy={energy} index={i} />
      ))}
    </View>
  );
}

const SIZE = 56;
const RING = 2;

export function VoiceFab({
  onPress,
  onLongPress,
  style,
}: {
  onPress: () => void;
  onLongPress?: () => void;
  /** Joylashuv (masalan, tab bar markazi) */
  style?: ViewStyle;
}) {
  const glow = useSharedValue(0.5);
  const scale = useSharedValue(1);
  useEffect(() => {
    glow.value = withRepeat(
      withTiming(1, { duration: 2000, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
    return () => cancelAnimation(glow);
  }, [glow]);
  const press = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));
  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));

  return (
    <Animated.View style={[styles.fabWrap, style, press]}>
      {/* Chegaraga yopishgan nur - "nafas oladi" */}
      <Animated.View pointerEvents="none" style={[styles.fabGlow, glowStyle]} />
      <Pressable
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
            () => {},
          );
          onPress();
        }}
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(
            () => {},
          );
          onLongPress?.();
        }}
        delayLongPress={350}
        onPressIn={() => {
          scale.value = withTiming(0.92, { duration: 120, easing: EMPHASIZED });
        }}
        onPressOut={() => {
          scale.value = withTiming(1, { duration: 220, easing: EMPHASIZED });
        }}
        style={styles.fabRing}
        accessibilityRole="button"
        accessibilityLabel="Ovozli yordamchi"
        accessibilityHint="Bosing - panel, uzoq bosing - darhol gapiring"
      >
        <View style={styles.fab}>
          <MaterialIcons name="auto-awesome" size={24} color={GEMINI_BLUE} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Bar({
  index,
  color,
  active,
}: {
  index: number;
  color: string;
  active: boolean;
}) {
  const h = useSharedValue(0.3);
  useEffect(() => {
    if (!active) {
      cancelAnimation(h);
      h.value = withTiming(0.3, { duration: 200 });
      return;
    }
    const d = 300 + index * 60;
    h.value = withDelay(
      index * 100,
      withRepeat(
        withSequence(
          withTiming(1, { duration: d, easing: Easing.inOut(Easing.sin) }),
          withTiming(0.25, { duration: d, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(h);
  }, [active, h, index]);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: h.value }] }));
  return (
    <Animated.View style={[styles.bar, { backgroundColor: color }, style]} />
  );
}

/** Tinglash ko'rsatkichi: Gemini rangidagi sakrovchi ustunlar */
export function VoiceBars({ active }: { active: boolean }) {
  return (
    <View style={styles.bars} accessibilityLabel="Tinglayapman">
      {GEMINI_COLORS.map((c, i) => (
        <Bar key={i} index={i} color={c} active={active} />
      ))}
    </View>
  );
}

/** Mikrofon tugmasi. Tinglashda - Gemini'dagi kabi ko'k doira, ichida to'lqin belgisi */
export function MicOrb({
  recording,
  disabled,
  dark,
  onPress,
}: {
  recording: boolean;
  disabled?: boolean;
  dark?: boolean;
  onPress: () => void;
}) {
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = recording
      ? withRepeat(
          withTiming(1.08, { duration: 650, easing: Easing.inOut(Easing.sin) }),
          -1,
          true,
        )
      : withTiming(1, { duration: 200 });
    return () => cancelAnimation(pulse);
  }, [recording, pulse]);
  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
        onPress();
      }}
      disabled={disabled}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={recording ? "To'xtatish" : "Gapirish"}
      style={[styles.orbWrap, { opacity: disabled ? 0.5 : 1 }]}
    >
      <Animated.View
        style={[
          styles.orb,
          recording
            ? styles.orbActive
            : { backgroundColor: dark ? "transparent" : "#eef3fe" },
          pulseStyle,
        ]}
      >
        <MaterialIcons
          name={recording ? "graphic-eq" : "mic"}
          size={22}
          color={recording ? "#fff" : dark ? "#e8eaed" : GEMINI_BLUE}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fabWrap: { width: SIZE, height: SIZE },
  fabGlow: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: SIZE / 2,
    backgroundColor: "#ffffff",
    boxShadow: geminiGlow(1.2),
  },
  fabRing: {
    flex: 1,
    borderRadius: SIZE / 2,
    padding: RING,
    experimental_backgroundImage: GEMINI_BORDER,
  },
  fab: {
    flex: 1,
    borderRadius: SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#ffffff",
  },
  bars: { flexDirection: "row", alignItems: "center", gap: 4, height: 24 },
  bar: { width: 5, height: 24, borderRadius: 3 },
  orbWrap: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  orb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  orbActive: { backgroundColor: "#1A73E8" },
});

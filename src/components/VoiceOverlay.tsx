// Gemini (Android) uslubidagi yordamchi oynasi:
// - ixcham: pastda suzuvchi qora "pill" ("Ask Gemini" kabi), och chegara, orqasida yumshoq oqib turuvchi nur
// - so'rov ketgach: Material "emphasized" egri chizig'i bilan yuqoriga kattalashib, oq panelga aylanadi
// Nurning kuchi holatga bog'liq: tinch — sokin, tinglash — yorqin va pulslanadi, o'ylash — tez oqadi.
import React, { useEffect, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { EMPHASIZED, GEMINI_BORDER, geminiGlow } from "./VoiceFab";

const COMPACT = 64;

const RING = 1.5;

export function VoiceOverlay({
  visible,
  expanded,
  recording,
  thinking,
  onClose,
  header,
  children,
}: {
  visible: boolean;
  /** false — ixcham pill (tinglash), true — to'liq panel (natijalar) */
  expanded: boolean;
  recording: boolean;
  thinking: boolean;
  onClose: () => void;
  /** Katta paneldagi sarlavha — shu joydan pastga surib yopiladi (boshqa modallar kabi) */
  header?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { height: screenH } = useWindowDimensions();
  const full = Math.min(screenH * 0.78, 680);

  const [mounted, setMounted] = useState(visible);
  const appear = useSharedValue(0);
  const grow = useSharedValue(expanded ? 1 : 0);
  const energy = useSharedValue(0.3);
  const dragY = useSharedValue(0);

  // Pastga surish: tutqich/sarlavhadan. Yetarlicha (100px) yoki tez surilsa yopiladi, aks holda qaytadi.
  // PanResponder bir marta yaratiladi: har renderda yangisi yaratilsa, surish o'rtasida holati (dy) yo'qolardi.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const pan = useRef(
    PanResponder.create({
      // Tugmalar (yangi suhbat, yopish) bosishni o'zi oladi; bo'sh joydan boshlangan teginishni biz olamiz
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) =>
        g.dy > 4 && Math.abs(g.dy) > Math.abs(g.dx),
      onMoveShouldSetPanResponderCapture: (_, g) =>
        g.dy > 8 && Math.abs(g.dy) > Math.abs(g.dx) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        dragY.value = Math.max(0, g.dy);
      },
      onPanResponderRelease: (_, g) => {
        if (g.dy > 100 || g.vy > 0.6) onCloseRef.current();
        else dragY.value = withTiming(0, { duration: 250, easing: EMPHASIZED });
      },
      onPanResponderTerminate: () => {
        dragY.value = withTiming(0, { duration: 250, easing: EMPHASIZED });
      },
    }),
  ).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      dragY.value = 0;
      appear.value = withTiming(1, { duration: 420, easing: EMPHASIZED });
    } else {
      appear.value = withTiming(0, {
        duration: 220,
        easing: Easing.in(Easing.quad),
      });
      const t = setTimeout(() => setMounted(false), 230);
      return () => clearTimeout(t);
    }
  }, [visible, appear, dragY]);

  useEffect(() => {
    grow.value = withTiming(expanded ? 1 : 0, {
      duration: 550,
      easing: EMPHASIZED,
    });
  }, [expanded, grow]);

  useEffect(() => {
    if (recording) {
      energy.value = withRepeat(
        withTiming(1, { duration: 700, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    } else if (thinking) {
      energy.value = withRepeat(
        withTiming(0.75, { duration: 1100, easing: Easing.inOut(Easing.sin) }),
        -1,
        true,
      );
    } else {
      energy.value = withTiming(expanded ? 0.15 : 0.35, { duration: 500 });
    }
    return () => cancelAnimation(energy);
  }, [recording, thinking, expanded, energy]);

  const backdrop = useAnimatedStyle(() => ({
    opacity:
      appear.value *
      (0.1 + grow.value * 0.3) *
      Math.max(0, 1 - dragY.value / 400),
  }));
  const frame = useAnimatedStyle(() => ({
    height: COMPACT + (full - COMPACT) * grow.value,
    opacity: appear.value,
    // Gemini kabi: markazdan yon tomonlarga yoyilib, biroz pastdan ko'tariladi
    transform: [
      { translateY: (1 - appear.value) * 24 + dragY.value },
      { scaleX: 0.6 + appear.value * 0.4 },
    ],
  }));
  const radius = useAnimatedStyle(() => ({
    borderRadius: COMPACT / 2 - grow.value * (COMPACT / 2 - 28),
  }));
  const innerRadius = useAnimatedStyle(() => ({
    borderRadius: COMPACT / 2 - grow.value * (COMPACT / 2 - 28) - RING,
  }));
  const card = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      grow.value,
      [0, 1],
      ["#ffffff", "#ffffff"],
    ),
  }));
  // Nur: tinchda xira, tinglashda pulslanadi; katta oq panelda sokinroq
  const glow = useAnimatedStyle(() => ({
    opacity: (0.45 + energy.value * 0.55) * (1 - grow.value * 0.5),
  }));

  if (!mounted) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, styles.backdrop, backdrop]}
      />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityLabel="Yopish"
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.bottom}
        pointerEvents="box-none"
      >
        <Animated.View style={[styles.frame, frame]}>
          <Animated.View
            pointerEvents="none"
            style={[styles.glow, radius, glow]}
          />
          <Animated.View style={[styles.ring, radius]}>
            <Animated.View style={[styles.card, innerRadius, card]}>
              <View style={styles.content}>
                {expanded && (
                  <View {...pan.panHandlers}>
                    <View style={styles.handle} />
                    {header}
                  </View>
                )}
                {children}
              </View>
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: "#000" },
  bottom: { flex: 1, justifyContent: "flex-end" },
  frame: { marginHorizontal: 14, marginBottom: 28 },
  glow: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#ffffff",
    boxShadow: geminiGlow(1.5),
  },
  ring: { flex: 1, padding: RING, experimental_backgroundImage: GEMINI_BORDER },
  card: { flex: 1, overflow: "hidden" },
  content: { flex: 1 },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#d1d5db",
    marginTop: 10,
    marginBottom: 2,
  },
});

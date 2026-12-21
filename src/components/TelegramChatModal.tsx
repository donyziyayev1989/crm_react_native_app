import TelegramChat from "@/components/TelegramChat";
import React from "react";
import { Modal, StyleSheet } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";

interface TelegramChatModalProps {
  visible: boolean;
  onClose: () => void;
  chatId: string;
  title: string;
  targetIdentifier: string;
  phone?: string;
}

/**
 * To'liq ekranli chat. Android edge-to-edge'da Modal ichida insetlar 0 bo'lib qolmasligi uchun
 * o'z SafeAreaProvider'i bor; orqaga tugmasi (onRequestClose) chatni yopadi.
 */
const TelegramChatModal = ({ visible, onClose, chatId, title, targetIdentifier, phone }: TelegramChatModalProps) => {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <SafeAreaProvider>
        <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
          <TelegramChat
            chatId={chatId}
            title={title}
            targetIdentifier={targetIdentifier}
            phone={phone}
            onClose={onClose}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
};

export default TelegramChatModal;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#fff" },
});

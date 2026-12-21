import { auth } from "@/supabase/auth";
import { LeadMessage, User } from "@/interfaces";
import { useRefData } from "@/providers/ReferenceData";
import db, { orderBy } from "@/services/database";
import { formatDateLabel, formatPhone, formatTime } from "@/utils/format";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { callPhone, openTelegram as openTelegramUtil } from "@utils/actions";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

interface TelegramChatProps {
  chatId: string; // lead_chats id (lead yoki mijoz id)
  title?: string;
  targetIdentifier: string; // bot uchun telefon yoki telegram_id
  phone?: string;
  onClose?: () => void;
  headerHeight?: number;
}

/** Bir xil yuboruvchining 5 daqiqa ichidagi ketma-ket xabarlari bitta guruh */
const GROUP_GAP_MS = 5 * 60 * 1000;

const initials = (name?: string) =>
  (name ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

const sameGroup = (a: LeadMessage | undefined, b: LeadMessage | undefined) => {
  if (!a || !b) return false;
  const ta = new Date(a.timestamp);
  const tb = new Date(b.timestamp);
  return (
    a.sender === b.sender &&
    a.user_id === b.user_id &&
    ta.toDateString() === tb.toDateString() &&
    Math.abs(tb.getTime() - ta.getTime()) < GROUP_GAP_MS
  );
};

const TelegramChat = ({ chatId, title, targetIdentifier, phone, onClose, headerHeight = 0 }: TelegramChatProps) => {
  const router = useRouter();
  const [history, setHistory] = useState<LeadMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const { usersById: users, customersById, loading: refLoading } = useRefData();
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  // Provider yuklanmaguncha noma'lum (null); keyin customers'da bormi-yo'qmi
  const isCustomer: boolean | null = refLoading ? null : !!customersById[chatId];
  const phoneNumber = phone || customersById[chatId]?.phone || "";
  const scrollViewRef = useRef<ScrollView>(null);
  const lastSeenMsgIdRef = useRef<string | undefined>(undefined);
  const firstScrollRef = useRef(true);

  useEffect(() => {
    if (!chatId) return;
    lastSeenMsgIdRef.current = undefined;
    firstScrollRef.current = true;
    setLoaded(false);

    // Chat ochilganda o'qilmaganlar 0
    db.lead_chats.set(chatId, { unread_count: 0, lead_id: chatId }).catch(console.error);

    const unsubscribe = db.lead_messages(chatId).watch(
      (msgs) => {
        setHistory(msgs);
        setLoaded(true);
        // Yangi mijoz xabari kelsa ham o'qilgan deb belgilaymiz (faqat oxirgi xabar o'zgarganda)
        const lastMsg = msgs[msgs.length - 1];
        if (lastMsg && lastMsg.sender === "customer" && lastMsg.id !== lastSeenMsgIdRef.current) {
          lastSeenMsgIdRef.current = lastMsg.id;
          db.lead_chats.set(chatId, { unread_count: 0, lead_id: chatId }).catch(console.error);
        }
      },
      orderBy("timestamp", "asc"),
    );

    return () => unsubscribe();
  }, [chatId]);

  const scrollToEnd = () => {
    // Birinchi ochilishda animatsiyasiz (ro'yxat boshidan "uchib" kelmasin)
    scrollViewRef.current?.scrollToEnd({ animated: !firstScrollRef.current });
    firstScrollRef.current = false;
  };

  const handleSendMessage = async () => {
    const text = message.trim();
    if (!text || !chatId || sending) return;

    setSending(true);
    setMessage("");
    const now = new Date().toISOString();
    try {
      await db.lead_chats.set(chatId, { lead_id: chatId, last_message: text, last_timestamp: now });
      await db.lead_messages(chatId).create({
        text,
        sender: "operator",
        timestamp: now,
        user_id: auth.currentUser?.uid,
      });
      // Telegram orqali yuborish xato bersa ham xabar bazada qoladi
      try {
        await openTelegramUtil(targetIdentifier, text);
      } catch (tgErr) {
        console.log("Telegram API sending delayed (offline?):", tgErr);
      }
    } catch {
      setMessage(text); // yozilgan matn yo'qolmasin
      Alert.alert("Xato", "Xabar yuborishda xatolik yuz berdi");
    } finally {
      setSending(false);
    }
  };

  const openInfo = () => {
    onClose?.();
    router.push(isCustomer ? `/customers/${chatId}` : `/leads/${chatId}`);
  };

  const canSend = !!message.trim() && !sending;

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.container}>
      {/* ── Sarlavha ── */}
      <View style={styles.header}>
        {onClose && (
          <Pressable onPress={onClose} hitSlop={8} style={styles.iconBtn} accessibilityLabel="Orqaga">
            <MaterialIcons name="arrow-back" size={24} color="#374151" />
          </Pressable>
        )}
        <Pressable
          onPress={isCustomer !== null ? openInfo : undefined}
          style={[styles.headerInfo, !onClose && { paddingLeft: 8 }]}
          accessibilityLabel={isCustomer ? "Mijoz ma'lumotlari" : "Lead ma'lumotlari"}
        >
          <View style={styles.headerAvatar}>
            <Text style={styles.headerAvatarText}>{initials(title) || "?"}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {title || "Telegram chat"}
            </Text>
            <View style={styles.headerSubRow}>
              <MaterialIcons name="telegram" size={13} color="#0088cc" />
              <Text style={styles.headerSub} numberOfLines={1}>
                {phoneNumber ? formatPhone(phoneNumber) : isCustomer ? "Mijoz" : "Lead"}
              </Text>
            </View>
          </View>
        </Pressable>
        {!!phoneNumber && (
          <Pressable
            onPress={() => callPhone(phoneNumber)}
            hitSlop={6}
            style={styles.iconBtn}
            accessibilityLabel="Qo'ng'iroq qilish"
          >
            <MaterialIcons name="phone" size={22} color="#10b981" />
          </Pressable>
        )}
        {isCustomer !== null && (
          <Pressable onPress={openInfo} hitSlop={6} style={styles.iconBtn} accessibilityLabel="Ma'lumotlar">
            <MaterialIcons name="info-outline" size={22} color="#6366f1" />
          </Pressable>
        )}
      </View>

      {/* ── Xabarlar ── */}
      <ScrollView
        ref={scrollViewRef}
        style={styles.history}
        contentContainerStyle={styles.historyContent}
        onContentSizeChange={scrollToEnd}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {!loaded ? (
          <ActivityIndicator style={{ marginTop: 40 }} color="#6366f1" />
        ) : history.length === 0 ? (
          <View style={styles.empty}>
            <MaterialIcons name="chat-bubble-outline" size={48} color="#d1d5db" />
            <Text style={styles.emptyText}>Hali xabar yo&apos;q. Birinchi xabarni yozing.</Text>
          </View>
        ) : (
          history.map((msg, index) => {
            const prev = history[index - 1];
            const next = history[index + 1];
            const mine = msg.sender === "operator";
            const showDate =
              !prev || new Date(prev.timestamp).toDateString() !== new Date(msg.timestamp).toDateString();
            const groupedWithPrev = sameGroup(prev, msg);
            const groupedWithNext = sameGroup(msg, next);
            const operator = msg.user_id ? users[msg.user_id] : undefined;

            return (
              <React.Fragment key={msg.id}>
                {showDate && (
                  <View style={styles.dateDivider}>
                    <View style={styles.dateLabel}>
                      <Text style={styles.dateText}>{formatDateLabel(msg.timestamp)}</Text>
                    </View>
                  </View>
                )}
                <View
                  style={[
                    styles.messageRow,
                    mine ? styles.myRow : styles.theirRow,
                    { marginTop: groupedWithPrev ? 2 : 10 },
                  ]}
                >
                  {mine && (
                    <View style={styles.avatarSlot}>
                      {/* Operator avatari guruhning oxirgi xabarida */}
                      {!groupedWithNext && (
                        <Pressable
                          onPress={() =>
                            msg.user_id &&
                            setSelectedUser(operator || { name: "Noma'lum", id: msg.user_id, email: "" })
                          }
                          style={styles.avatarContainer}
                          accessibilityLabel="Operator"
                        >
                          {operator?.photoURL ? (
                            <Image source={{ uri: operator.photoURL }} style={styles.avatar} />
                          ) : (
                            <View style={styles.avatarPlaceholder}>
                              <Text style={styles.avatarInitial}>{initials(operator?.name) || "O"}</Text>
                            </View>
                          )}
                        </Pressable>
                      )}
                    </View>
                  )}
                  <View
                    style={[
                      styles.messageBubble,
                      mine ? styles.myMessage : styles.theirMessage,
                      !groupedWithNext && (mine ? { borderBottomRightRadius: 4 } : { borderBottomLeftRadius: 4 }),
                    ]}
                  >
                    {mine && !groupedWithPrev && operator?.name ? (
                      <Text style={styles.operatorName}>{operator.name}</Text>
                    ) : null}
                    <Text selectable style={[styles.messageText, mine ? styles.myText : styles.theirText]}>
                      {msg.text}
                    </Text>
                    <Text style={[styles.timestamp, mine ? styles.myTime : styles.theirTime]}>
                      {formatTime(msg.timestamp)}
                    </Text>
                  </View>
                </View>
              </React.Fragment>
            );
          })
        )}
      </ScrollView>

      {/* ── Yozish maydoni ── */}
      <View style={styles.inputArea}>
        <TextInput
          multiline
          style={styles.input}
          placeholder="Xabar yozing..."
          placeholderTextColor="#9ca3af"
          value={message}
          onChangeText={setMessage}
          onFocus={() => setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 150)}
        />
        <Pressable
          onPress={handleSendMessage}
          disabled={!canSend}
          style={[styles.sendBtn, !canSend && styles.disabledBtn]}
          accessibilityLabel="Yuborish"
        >
          {sending ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <MaterialIcons name="send" size={20} color="#fff" style={{ marginLeft: 2 }} />
          )}
        </Pressable>
      </View>

      <Modal
        visible={!!selectedUser}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setSelectedUser(null)}
      >
        <Pressable style={styles.modalOverlay} onPress={() => setSelectedUser(null)}>
          <View style={styles.modalContent}>
            {selectedUser?.photoURL ? (
              <Image source={{ uri: selectedUser.photoURL }} style={styles.modalAvatar} />
            ) : (
              <View style={[styles.avatarPlaceholder, styles.modalAvatarPlaceholder]}>
                <Text style={styles.modalAvatarInitial}>{selectedUser?.name?.charAt(0).toUpperCase() || "U"}</Text>
              </View>
            )}
            <Text style={styles.modalName}>{selectedUser?.name}</Text>
            <Text style={styles.modalEmail}>{selectedUser?.email}</Text>
            {selectedUser?.role && (
              <View style={styles.roleBadge}>
                <Text style={styles.roleText}>{selectedUser.role}</Text>
              </View>
            )}
            <Pressable style={styles.closeModalBtn} onPress={() => setSelectedUser(null)}>
              <Text style={styles.closeModalBtnText}>Yopish</Text>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </KeyboardAvoidingView>
  );
};

export default TelegramChat;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#eef0f6" },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 8,
    backgroundColor: "#fff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#e5e7eb",
  },
  iconBtn: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  headerInfo: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 2 },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "#6366f1",
    alignItems: "center",
    justifyContent: "center",
  },
  headerAvatarText: { color: "#fff", fontWeight: "700", fontSize: 15 },
  headerTitle: { fontSize: 16, fontWeight: "700", color: "#111827" },
  headerSubRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 1 },
  headerSub: { fontSize: 12, color: "#6b7280" },
  history: { flex: 1 },
  historyContent: { paddingHorizontal: 10, paddingVertical: 12, flexGrow: 1 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 40 },
  emptyText: { color: "#9ca3af", marginTop: 8, textAlign: "center" },
  messageRow: { flexDirection: "row", alignItems: "flex-end", gap: 6, maxWidth: "88%" },
  myRow: { flexDirection: "row-reverse", alignSelf: "flex-end" },
  theirRow: { alignSelf: "flex-start" },
  avatarSlot: { width: 28 },
  messageBubble: { flexShrink: 1, paddingHorizontal: 12, paddingTop: 7, paddingBottom: 5, borderRadius: 18 },
  myMessage: { backgroundColor: "#6366f1" },
  theirMessage: {
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 1,
    elevation: 1,
  },
  operatorName: { fontSize: 12, fontWeight: "700", color: "#e0e7ff", marginBottom: 2 },
  messageText: { fontSize: 15, lineHeight: 20 },
  myText: { color: "#fff" },
  theirText: { color: "#1f2937" },
  timestamp: { fontSize: 10, marginTop: 2, alignSelf: "flex-end" },
  myTime: { color: "rgba(255,255,255,0.75)" },
  theirTime: { color: "#9ca3af" },
  inputArea: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "#fff",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "#e5e7eb",
  },
  input: {
    flex: 1,
    backgroundColor: "#f3f4f6",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 11,
    paddingBottom: 11,
    minHeight: 44,
    maxHeight: 120,
    fontSize: 15,
    color: "#111827",
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#6366f1",
    justifyContent: "center",
    alignItems: "center",
  },
  disabledBtn: { backgroundColor: "#c7d2fe" },
  dateDivider: { alignItems: "center", marginTop: 14, marginBottom: 4 },
  dateLabel: { backgroundColor: "rgba(0,0,0,0.06)", paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12 },
  dateText: { fontSize: 12, color: "#6b7280", fontWeight: "600" },
  avatarContainer: { width: 28, height: 28, borderRadius: 14, overflow: "hidden" },
  avatar: { width: "100%", height: "100%" },
  avatarPlaceholder: {
    width: "100%",
    height: "100%",
    backgroundColor: "#e0e7ff",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitial: { fontSize: 11, color: "#4338ca", fontWeight: "700" },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContent: { backgroundColor: "#fff", borderRadius: 20, padding: 24, width: "80%", alignItems: "center", gap: 12 },
  modalAvatar: { width: 80, height: 80, borderRadius: 40 },
  modalAvatarPlaceholder: { width: 80, height: 80, borderRadius: 40 },
  modalAvatarInitial: { fontSize: 32, color: "#4338ca", fontWeight: "600" },
  modalName: { fontSize: 20, fontWeight: "700", color: "#111827" },
  modalEmail: { fontSize: 14, color: "#6b7280" },
  roleBadge: { backgroundColor: "#e0e7ff", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  roleText: { color: "#4338ca", fontSize: 12, fontWeight: "600", textTransform: "capitalize" },
  closeModalBtn: {
    marginTop: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: "#f3f4f6",
    borderRadius: 10,
  },
  closeModalBtnText: { color: "#374151", fontWeight: "600" },
});

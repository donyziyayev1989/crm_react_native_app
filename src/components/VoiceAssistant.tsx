// Ovozli yordamchi: mikrofon tugmasi (FAB) + pastki panel. Matn TinyASR'dan (qurilmada) yoki qo'lda kiritiladi,
// Gemini (voice-agent) tool'lar orqali qidiradi va qoralama taklif qiladi. Yozish faqat operator tasdig'i bilan:
// qoralama OrderModal / CustomerForm'da ochiladi, "Saqlash"ni operator bosadi.
import { Customer, Order, WithId } from "@/interfaces";
import { useRefData } from "@/providers/ReferenceData";
import { asr } from "@/services/asr";
import { askAgent, type GeminiContent } from "@/services/voiceAgent";
import { formatDate, formatPhone, formatTime } from "@/utils/format";
import { digitsOnly } from "@/utils/phone";
import type {
  CallType,
  CustomerDraft,
  OrderDraft,
  VoiceAction,
} from "@/utils/voice_tools";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useRouter } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import CustomerForm from "./CustomerForm";
import CustomModal from "./CustomModal";
import OrderModal from "./OrderModal";
import { voiceEvents } from "@/utils/voice_events";
import { MicOrb, VoiceBars } from "./VoiceFab";
import { VoiceOverlay } from "./VoiceOverlay";

type Message =
  | { id: number; role: "user"; text: string }
  | { id: number; role: "assistant"; text: string; actions: VoiceAction[] }
  | { id: number; role: "error"; text: string };

// Fast Refresh modulni qayta yuklasa ham eski xabarlar bilan to'qnashmasin
let nextId = Date.now();

const EXAMPLES = [
  "Alisher degan mijozni top",
  "Oxirgi partiyada nechta qoldi?",
  "Karimovga 10 ta kurka buyurtma yoz",
  "Oxirgi qo'ng'iroq qilgan raqamni mijoz qil",
  "Dilshod kiritgan yangi buyurtmalar",
];

const CALL_ICONS: Record<
  CallType,
  React.ComponentProps<typeof MaterialIcons>["name"]
> = {
  incoming: "call-received",
  outgoing: "call-made",
  missed: "call-missed",
  other: "call",
};

const formatCallTime = (ts: number) =>
  `${formatDate(new Date(ts))} ${formatTime(ts)}`;

const VoiceAssistant = () => {
  const router = useRouter();
  const ref = useRefData();
  const [open, setOpen] = useState(false);
  /** false — ixcham pill (uzoq bosib tinglash), true — to'liq panel */
  const [expanded, setExpanded] = useState(true);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [asrReady, setAsrReady] = useState(false);
  const [modelProgress, setModelProgress] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const history = useRef<GeminiContent[]>([]);
  const scrollRef = useRef<ScrollView>(null);

  const [orderDraft, setOrderDraft] = useState<OrderDraft | null>(null);
  const [customerDraft, setCustomerDraft] = useState<CustomerDraft | null>(
    null,
  );

  useEffect(() => {
    asr
      .available()
      .then(setAsrReady)
      .catch(() => setAsrReady(false));
  }, []);

  type NewMessage = Message extends infer M
    ? M extends Message
      ? Omit<M, "id">
      : never
    : never;
  const push = (m: NewMessage) => {
    // id updater'dan tashqarida: React updater'ni qayta chaqirsa ham bir xil id ikki marta chiqmaydi
    const id = nextId++;
    setMessages((prev) => [...prev, { ...m, id } as Message]);
  };

  const send = async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || busy) return;
    setInput("");
    setExpanded(true); // so'rov ketdi — pill prujina bilan kattalashib natijani ko'rsatadi
    push({ role: "user", text });
    setBusy(true);
    try {
      const turn = await askAgent(text, history.current, {
        customers: ref.customers,
        products: ref.products,
        lots: ref.lots,
        customersById: ref.customersById,
        users: ref.users,
        regions: ref.regions,
        districts: ref.districts,
      });
      history.current = turn.history;
      push({ role: "assistant", text: turn.reply, actions: turn.actions });
      // Bitta qoralama bo'lsa formani darhol ochamiz (saqlash baribir operatorda)
      const drafts = turn.actions.filter(
        (a) => a.kind === "order_draft" || a.kind === "customer_draft",
      );
      if (drafts.length === 1) runAction(drafts[0]);
      const nav = turn.actions.find((a) => a.kind === "open");
      if (nav) runAction(nav);
    } catch (e: any) {
      push({ role: "error", text: e?.message ?? "Xatolik" });
    } finally {
      setBusy(false);
    }
  };

  const toggleMic = async () => {
    try {
      if (!recording) {
        setModelProgress(0);
        await asr.prepare((p) => setModelProgress(p));
        setModelProgress(null);
        // Nomlar bo'yicha "biasing": mahsulot va partiya nomlari yaxshiroq tanilsin
        const words = [
          ...(ref.products ?? []).map((p: any) => p.name),
          ...(ref.lots ?? []).map((l: any) => l.name),
        ]
          .filter(Boolean)
          .join(", ")
          .slice(0, 1000);
        setInput("");
        await asr.start((partial) => setInput(partial), words);
        setRecording(true);
      } else {
        setRecording(false);
        const text = await asr.stop();
        if (text.trim()) send(text);
      }
    } catch (e: any) {
      setRecording(false);
      setModelProgress(null);
      push({ role: "error", text: e?.message ?? "Mikrofon xatosi" });
    }
  };

  /** Bosish — to'liq panel (yozish yoki mikrofon) */
  const openFull = () => {
    setExpanded(true);
    setOpen(true);
  };
  /** Uzoq bosish — Gemini kabi ixcham pill, mikrofon darhol yoqiladi */
  const openListening = () => {
    if (busy) return openFull();
    setExpanded(false);
    setOpen(true);
    if (asrReady && !recording) toggleMic();
  };

  // Tab bar markazidagi Gemini tugmasi shu yerga signal yuboradi
  const handlers = useRef({ openFull, openListening });
  handlers.current = { openFull, openListening };
  useEffect(
    () =>
      voiceEvents.subscribe((e) =>
        e === "listen"
          ? handlers.current.openListening()
          : handlers.current.openFull(),
      ),
    [],
  );

  /** Panel yopilsa tinglashni to'xtatamiz (matn yuborilmaydi) */
  const close = () => {
    setOpen(false);
    if (recording) {
      setRecording(false);
      asr.stop().catch(() => {});
    }
  };

  const reset = () => {
    history.current = [];
    setMessages([]);
  };

  const go = (screen: string, id?: string) => {
    setOpen(false);
    switch (screen) {
      case "customer":
        return router.push({
          pathname: "/customers/[customerId]",
          params: { customerId: id! },
        });
      case "order":
        return router.push({
          pathname: "/orders/[orderId]",
          params: { orderId: id! },
        });
      case "lot":
        return router.push({
          pathname: "/lots/[lotId]",
          params: { lotId: id! },
        });
      default:
        return router.push(`/${screen}` as any);
    }
  };

  // Android ochiq Modal ustida ikkinchisini ishonchli ko'rsatmaydi: avval yordamchini yopamiz,
  // yopilish animatsiyasi (300 ms) tugagach qoralama formasini ochamiz.
  const openDraft = (fn: () => void) => {
    setOpen(false);
    setTimeout(fn, 350);
  };
  const openCustomerDraft = (d: CustomerDraft) =>
    openDraft(() => setCustomerDraft(d));
  /** Qoralama saqlanmay yopilsa suhbatga qaytamiz */
  const backToAssistant = () =>
    setTimeout(() => {
      setExpanded(true);
      setOpen(true);
    }, 350);

  function runAction(a: VoiceAction) {
    if (a.kind === "order_draft") openDraft(() => setOrderDraft(a.draft));
    else if (a.kind === "customer_draft") openCustomerDraft(a.draft);
    else if (a.kind === "open") go(a.screen, a.id);
  }

  const renderAction = (a: VoiceAction, i: number) => {
    switch (a.kind) {
      case "customers":
        return (
          <View key={i} style={styles.card}>
            {a.items.map((c: WithId<Customer>) => (
              <Pressable
                key={c.id}
                style={styles.row}
                onPress={() => go("customer", c.id)}
              >
                <MaterialIcons name="person" size={18} color="#6366f1" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{c.name}</Text>
                  <Text style={styles.rowSub}>
                    {formatPhone(c.phone)} ·{" "}
                    {[c.region_name, c.district_name]
                      .filter(Boolean)
                      .join(", ")}
                  </Text>
                </View>
                <MaterialIcons name="chevron-right" size={18} color="#9ca3af" />
              </Pressable>
            ))}
          </View>
        );
      case "orders":
        return (
          <View key={i} style={styles.card}>
            {a.items.map((o: WithId<Order>) => (
              <Pressable
                key={o.id}
                style={styles.row}
                onPress={() => go("order", o.id)}
              >
                <MaterialIcons name="receipt" size={18} color="#6366f1" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>
                    {ref.customersById[o.customer_id]?.name ?? "—"} ·{" "}
                    {o.product_count} ta
                  </Text>
                  <Text style={styles.rowSub}>
                    {formatDate(o.date)} · {ref.lotsById[o.lotId]?.name ?? ""} ·{" "}
                    {o.state}
                  </Text>
                </View>
                <MaterialIcons name="chevron-right" size={18} color="#9ca3af" />
              </Pressable>
            ))}
          </View>
        );
      case "calls":
        return (
          <View key={i} style={styles.card}>
            {a.items.map((c, k) => (
              <Pressable
                key={`${c.timestamp}-${k}`}
                style={styles.row}
                onPress={() =>
                  c.customer
                    ? go("customer", c.customer.id)
                    : openCustomerDraft({
                        name: c.contact,
                        phone: digitsOnly(c.phone),
                      })
                }
              >
                <MaterialIcons
                  name={CALL_ICONS[c.type]}
                  size={18}
                  color={c.type === "missed" ? "#ef4444" : "#6366f1"}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>
                    {formatPhone(c.phone)}
                    {c.customer || c.contact
                      ? ` · ${c.customer?.name ?? c.contact}`
                      : ""}
                  </Text>
                  <Text style={styles.rowSub}>
                    {formatCallTime(c.timestamp)} ·{" "}
                    {c.customer ? "mijoz" : "yangi mijoz qilish"}
                  </Text>
                </View>
                <MaterialIcons
                  name={c.customer ? "chevron-right" : "person-add"}
                  size={18}
                  color="#9ca3af"
                />
              </Pressable>
            ))}
          </View>
        );
      case "order_draft":
        return (
          <Pressable
            key={i}
            style={[styles.card, styles.draft]}
            onPress={() => runAction(a)}
          >
            <MaterialIcons name="edit-note" size={20} color="#6366f1" />
            <Text style={styles.draftText}>
              Buyurtma qoralamasi — ochib tekshiring
            </Text>
          </Pressable>
        );
      case "customer_draft":
        return (
          <Pressable
            key={i}
            style={[styles.card, styles.draft]}
            onPress={() => runAction(a)}
          >
            <MaterialIcons name="person-add" size={20} color="#6366f1" />
            <Text style={styles.draftText}>
              Mijoz qoralamasi: {a.draft.name}
            </Text>
          </Pressable>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <VoiceOverlay
        visible={open}
        expanded={expanded}
        recording={recording}
        thinking={busy}
        onClose={close}
        header={
          <View style={styles.header}>
            <MaterialIcons name="auto-awesome" size={20} color="#4285F4" />
            <Text style={styles.title}>Ovozli yordamchi</Text>
            {messages.length > 0 && (
              <Pressable
                onPress={reset}
                style={styles.iconBtn}
                accessibilityLabel="Yangi suhbat"
              >
                <MaterialIcons name="refresh" size={22} color="#6b7280" />
              </Pressable>
            )}
            <Pressable
              onPress={close}
              style={styles.iconBtn}
              accessibilityLabel="Yopish"
            >
              <MaterialIcons name="close" size={22} color="#6b7280" />
            </Pressable>
          </View>
        }
      >
        {expanded && (
          <ScrollView
            ref={scrollRef}
            style={styles.messages}
            onContentSizeChange={() =>
              scrollRef.current?.scrollToEnd({ animated: true })
            }
            keyboardShouldPersistTaps="handled"
          >
            {messages.length === 0 && (
              <View style={{ gap: 8 }}>
                <Text style={styles.hint}>
                  {asrReady
                    ? "Mikrofonni bosib gapiring yoki yozing."
                    : "Buyruqni yozing (bu qurilmada ovoz moduli yo'q)."}
                </Text>
                {EXAMPLES.map((e) => (
                  <Pressable
                    key={e}
                    style={styles.example}
                    onPress={() => send(e)}
                  >
                    <Text style={styles.exampleText}>{e}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {messages.map((m) => (
              <View key={m.id} style={{ marginBottom: 10 }}>
                <View
                  style={[
                    styles.bubble,
                    m.role === "user"
                      ? styles.userBubble
                      : m.role === "error"
                        ? styles.errorBubble
                        : styles.botBubble,
                  ]}
                >
                  <Text
                    style={m.role === "user" ? styles.userText : styles.botText}
                  >
                    {m.text || "…"}
                  </Text>
                </View>
                {m.role === "assistant" && m.actions.map(renderAction)}
              </View>
            ))}
            {busy && (
              <View style={styles.thinking}>
                <VoiceBars active />
                <Text style={styles.hint}>O'ylayapman…</Text>
              </View>
            )}
          </ScrollView>
        )}

        <View style={[styles.inputRow, !expanded && styles.inputRowCompact]}>
          {recording && <VoiceBars active />}
          <TextInput
            style={[styles.input, !expanded && styles.inputCompact]}
            value={input}
            onChangeText={setInput}
            placeholder={
              modelProgress !== null
                ? `Ovoz modeli yuklanmoqda… ${Math.round(modelProgress * 100)}%`
                : recording
                  ? "Tinglayapman…"
                  : "Buyruq…"
            }
            placeholderTextColor="#9ca3af"
            multiline={expanded}
            editable={!busy}
          />
          {asrReady && (
            <MicOrb
              dark={false}
              recording={recording}
              disabled={modelProgress !== null || busy}
              onPress={toggleMic}
            />
          )}
          <Pressable
            onPress={() => send()}
            disabled={busy || !input.trim()}
            style={styles.iconBtn}
          >
            <MaterialIcons
              name="send"
              size={22}
              color={
                busy || !input.trim()
                  ? expanded
                    ? "#d1d5db"
                    : "#d1d5db"
                  : expanded
                    ? "#4285F4"
                    : "#4285F4"
              }
            />
          </Pressable>
        </View>
      </VoiceOverlay>

      <OrderModal
        visible={!!orderDraft}
        draft={orderDraft}
        onClose={() => {
          setOrderDraft(null);
          backToAssistant();
        }}
      />

      <CustomModal
        visible={!!customerDraft}
        onClose={() => {
          setCustomerDraft(null);
          backToAssistant();
        }}
        modalTitle="Yangi mijoz"
        // CustomerForm ildizi flex:1 — balandliksiz sheet'da 0 ga siqilib ko'rinmay qolardi
        sheetStyle={{ height: "90%" }}
      >
        {customerDraft && (
          <CustomerForm
            isInModal
            hideOrders
            initialData={{
              name: customerDraft.name,
              phone: customerDraft.phone ?? "",
              region_name: customerDraft.region_name ?? "",
              district_name: customerDraft.district_name ?? "",
              note: customerDraft.note ?? "",
              user_id: "",
              tag_ids: [],
              rates: 0,
              order_ids: [],
            }}
            onSuccess={() => setCustomerDraft(null)}
            onCancel={() => {
              setCustomerDraft(null);
              backToAssistant();
            }}
          />
        )}
      </CustomModal>
    </>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  title: { flex: 1, fontSize: 17, fontWeight: "700", color: "#111827" },
  inputRowCompact: {
    flex: 1,
    borderTopWidth: 0,
    paddingTop: 0,
    paddingHorizontal: 10,
  },
  inputCompact: {
    borderWidth: 0,
    backgroundColor: "transparent",
    fontSize: 16,
    color: "#4285F4",
  },
  thinking: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginVertical: 8,
  },
  messages: { flex: 1, paddingHorizontal: 14 },
  hint: { color: "#6b7280", marginBottom: 4 },
  example: {
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 12,
    padding: 10,
  },
  exampleText: { color: "#4b5563" },
  bubble: { padding: 10, borderRadius: 14, maxWidth: "90%" },
  userBubble: { backgroundColor: "#6366f1", alignSelf: "flex-end" },
  botBubble: { backgroundColor: "#f3f4f6", alignSelf: "flex-start" },
  errorBubble: { backgroundColor: "#fee2e2", alignSelf: "flex-start" },
  userText: { color: "#fff" },
  botText: { color: "#111827" },
  card: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 12,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#f3f4f6",
  },
  rowTitle: { fontWeight: "600", color: "#111827" },
  rowSub: { color: "#6b7280", fontSize: 12 },
  draft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderColor: "#c7d2fe",
    backgroundColor: "#eef2ff",
  },
  draftText: { color: "#4338ca", fontWeight: "600", flex: 1 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 8,
    borderTopWidth: 1,
    borderTopColor: "#f3f4f6",
  },
  input: {
    flex: 1,
    maxHeight: 100,
    borderWidth: 1,
    borderColor: "#e5e7eb",
    borderRadius: 24,
    backgroundColor: "#fff",
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  iconBtn: { padding: 8, borderRadius: 20 },
});

export default VoiceAssistant;

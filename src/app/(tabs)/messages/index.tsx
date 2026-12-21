import Loading from "@/components/Loading";
import { useRefData } from "@/providers/ReferenceData";
import db, { orderBy } from "@/services/database";
import { chatEvents } from "@/utils/chat_events";
import { formatPhone, formatTime } from "@/utils/format";
import { digitsOnly } from "@/utils/phone";
import { toLatin } from "@/utils/translit";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Lead, LeadChat } from "@interfaces/index";
import { Tabs } from "expo-router";
import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";

type Target = { name: string; identifier: string; phone: string; source?: string };

const norm = (s: string | undefined | null) =>
  toLatin(s).toLowerCase().replace(/['`‘’ʻʼ]/g, "").trim();

/** Ism bosh harflari avatar uchun */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

const AVATAR_COLORS = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ec4899", "#8b5cf6", "#14b8a6"];
const avatarColor = (key: string) => {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
};

const Messages = () => {
  const [chats, setChats] = useState<LeadChat[]>([]);
  const { customers } = useRefData();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const deferredQ = useDeferredValue(q);

  useEffect(() => {
    const unsubChats = db.lead_chats.watch(
      (data) => {
        setChats(data);
        setLoading(false);
      },
      orderBy("last_timestamp", "desc"),
    );
    // Ismlar uchun (chat id = lead id yoki mijoz id)
    const unsubLeads = db.leads.watch(setLeads);
    return () => {
      unsubChats();
      unsubLeads();
    };
  }, []);

  const nameMap = useMemo(() => {
    const map: Record<string, Target> = {};
    customers.forEach((c) => {
      if (c.id) map[c.id] = { name: c.name, identifier: c.telegram_id || c.phone, phone: c.phone };
    });
    leads.forEach((l) => {
      if (l.id)
        map[l.id] = { name: l.name, identifier: l.telegram_id || l.phone, phone: l.phone, source: l.source };
    });
    return map;
  }, [customers, leads]);

  const unreadTotal = useMemo(() => chats.filter((c) => (c.unread_count || 0) > 0).length, [chats]);

  const results = useMemo(() => {
    const qn = norm(deferredQ);
    const qDigits = digitsOnly(deferredQ);
    return chats.filter((chat) => {
      if (unreadOnly && !(chat.unread_count || 0)) return false;
      if (!qn) return true;
      const t = nameMap[chat.id || chat.lead_id];
      const byName = !!t && norm(t.name).includes(qn);
      const byPhone = !!t && qDigits.length >= 3 && digitsOnly(t.phone).includes(qDigits);
      const byText = norm(chat.last_message).includes(qn);
      return byName || byPhone || byText;
    });
  }, [chats, deferredQ, unreadOnly, nameMap]);

  const isFiltered = unreadOnly || q.trim() !== "";

  const renderChatItem = ({ item }: { item: LeadChat }) => {
    const id = item.id || item.lead_id;
    const target = nameMap[id] || { name: "Noma'lum foydalanuvchi", identifier: "", phone: "" };
    const unread = item.unread_count || 0;

    return (
      <Pressable
        onPress={() => chatEvents.emit({ chatId: id, title: target.name, targetIdentifier: target.identifier, phone: target.phone })}
        className={`flex-row items-center rounded-2xl px-3 py-3 shadow-sm ${
          unread ? "bg-indigo-50 shadow-indigo-200/50" : "bg-white shadow-slate-400/30"
        }`}
        accessibilityLabel={`${target.name} bilan suhbat${unread ? `, ${unread} ta o'qilmagan` : ""}`}
      >
        <View
          className="w-12 h-12 rounded-full items-center justify-center"
          style={{ backgroundColor: avatarColor(id) }}
        >
          <Text className="text-white font-bold text-base">{initials(target.name)}</Text>
        </View>

        <View className="flex-1 ml-3">
          <View className="flex-row items-center">
            <Text
              numberOfLines={1}
              className={`flex-1 text-base ${unread ? "font-bold text-gray-900" : "font-semibold text-gray-800"}`}
            >
              {target.name || "Ismsiz"}
            </Text>
            <Text className={`text-xs ml-2 ${unread ? "text-indigo-600 font-semibold" : "text-gray-400"}`}>
              {formatTime(item.last_timestamp)}
            </Text>
          </View>

          <View className="flex-row items-center mt-1">
            <Text
              numberOfLines={1}
              className={`flex-1 text-sm ${unread ? "text-gray-800 font-medium" : "text-gray-500"}`}
            >
              {item.last_message || "Xabar yo'q"}
            </Text>
            {unread > 0 && (
              <View className="ml-2 min-w-[20px] h-5 px-1.5 rounded-full bg-indigo-500 items-center justify-center">
                <Text className="text-white text-[11px] font-bold">{unread > 99 ? "99+" : unread}</Text>
              </View>
            )}
          </View>

          {!!target.phone && (
            <View className="flex-row items-center mt-1 gap-1">
              <MaterialIcons
                name={target.source === "website" ? "language" : target.source === "manual" ? "person" : "telegram"}
                size={14}
                color="#9ca3af"
              />
              <Text className="text-xs text-gray-400">{formatPhone(target.phone)}</Text>
            </View>
          )}
        </View>
      </Pressable>
    );
  };

  return (
    <View className="flex-1 bg-[#F2F2F2]">
      {/* Sarlavha ko'rinsin: panel status bar ostiga kirib ketmasin */}
      <Tabs.Screen options={{ headerShown: true }} />
      {/* Qidiruv paneli — mijozlar/xaridlar bilan bir xil dizayn */}
      <View className="bg-white pb-2">
        <View className="flex-row items-center px-3 pt-3 gap-2">
          <View className="flex-1 flex-row items-center bg-gray-100 rounded-xl px-3">
            <MaterialIcons name="search" size={22} color="#9ca3af" />
            <TextInput
              placeholder="Ism, telefon yoki xabar"
              placeholderTextColor="#9ca3af"
              value={q}
              onChangeText={setQ}
              returnKeyType="search"
              autoCorrect={false}
              className="flex-1 py-3 px-2 text-base text-gray-800"
            />
            {q !== "" && (
              <Pressable onPress={() => setQ("")} hitSlop={10} accessibilityLabel="Qidiruvni tozalash">
                <MaterialIcons name="cancel" size={20} color="#9ca3af" />
              </Pressable>
            )}
          </View>
          <Pressable
            onPress={() => setUnreadOnly((s) => !s)}
            accessibilityLabel="Faqat o'qilmaganlar"
            className={`w-12 h-12 rounded-xl items-center justify-center ${
              unreadOnly ? "bg-indigo-50" : "bg-gray-100"
            }`}
          >
            <MaterialIcons name="mark-chat-unread" size={22} color={unreadOnly ? "#6366f1" : "#6b7280"} />
            {unreadTotal > 0 && (
              <View className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-indigo-500 items-center justify-center">
                <Text className="text-white text-[11px] font-bold">{unreadTotal}</Text>
              </View>
            )}
          </Pressable>
        </View>

        <View className="flex-row items-center justify-between px-3 pt-2">
          <Text className="text-sm text-gray-500">
            {isFiltered
              ? `${results.length} ta topildi (jami ${chats.length})`
              : `${chats.length} ta suhbat${unreadTotal ? ` · ${unreadTotal} ta o'qilmagan` : ""}`}
          </Text>
          {isFiltered && (
            <Pressable
              onPress={() => {
                setQ("");
                setUnreadOnly(false);
              }}
              hitSlop={8}
            >
              <Text className="text-sm font-semibold text-indigo-600">Tozalash</Text>
            </Pressable>
          )}
        </View>
      </View>

      {loading ? (
        <Loading color="#6366f1" />
      ) : (
        <FlatList
          data={results}
          renderItem={renderChatItem}
          keyExtractor={(item) => item.id || item.lead_id}
          contentContainerStyle={{ padding: 8, gap: 8, paddingBottom: 100 }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <View className="items-center pt-16 px-6">
              <MaterialIcons name={isFiltered ? "search-off" : "chat-bubble-outline"} size={48} color="#d1d5db" />
              <Text className="text-gray-500 mt-3 text-center">
                {chats.length === 0
                  ? "Hali xabarlar yo'q"
                  : unreadOnly && !q.trim()
                    ? "O'qilmagan xabarlar yo'q"
                    : "Bunday suhbat topilmadi. Qidiruvni o'zgartiring."}
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
};

export default Messages;

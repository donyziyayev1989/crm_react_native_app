import Card from "@/components/Card";
import SimpleCrudScreen from "@/components/SimpleCrudScreen";
import { useFeedingTemplates } from "@/hooks/useFeedingConfig";
import { FeedingStep, FeedingTemplate, WithId } from "@/interfaces";
import db from "@/services/database";
import { orderBy } from "@/services/query";
import { parseFeedingDay } from "@/utils/feeding";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import React, { useEffect, useState } from "react";
import { Alert, FlatList, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";

type FeedingFormValues = { day: string; title: string; note: string };
const emptyForm: FeedingFormValues = { day: "", title: "", note: "" };

export default function FeedingScreen() {
  const [steps, setSteps] = useState<WithId<FeedingStep>[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = db.feeding_steps.watch(
      (data) => {
        setSteps(data as WithId<FeedingStep>[]);
        setLoading(false);
      },
      orderBy("day", "asc"),
      orderBy("sort", "asc"),
    );
    return () => unsub();
  }, []);

  const templates = useFeedingTemplates();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = templates.find((t) => t.id === selectedId) ?? templates[0] ?? null;
  const visibleSteps = selected ? steps.filter((s) => s.template_id === selected.id) : [];

  // Shablon qo'shish / nomini o'zgartirish
  const [tplModal, setTplModal] = useState<{ editing: WithId<FeedingTemplate> | null } | null>(null);
  const [tplName, setTplName] = useState("");
  const openTplModal = (editing: WithId<FeedingTemplate> | null) => {
    setTplName(editing?.name ?? "");
    setTplModal({ editing });
  };
  const saveTemplate = async () => {
    const name = tplName.trim();
    if (!name) return Alert.alert("Xato", "Shablon nomini kiriting");
    const editing = tplModal?.editing;
    setTplModal(null);
    try {
      if (editing) await db.feeding_templates.update(editing.id, { name });
      else setSelectedId(await db.feeding_templates.create({ name, is_default: false }));
    } catch {
      Alert.alert("Xato", "Saqlab bo'lmadi");
    }
  };
  const deleteTemplate = (t: WithId<FeedingTemplate>) => {
    if (t.is_default) return Alert.alert("Diqqat", "Standart shablonni o'chirib bo'lmaydi");
    Alert.alert(
      "O'chirish",
      `"${t.name}" shabloni va uning barcha qadamlari o'chirilsinmi? Bu shablondagi partiyalar standart shablonga o'tadi.`,
      [
        { text: "Yo'q", style: "cancel" },
        {
          text: "Ha",
          style: "destructive",
          onPress: async () => {
            try {
              await db.feeding_templates.delete(t.id);
              setSelectedId(null);
            } catch {
              Alert.alert("Xato", "O'chirib bo'lmadi");
            }
          },
        },
      ],
    );
  };

  const [hour, setHour] = useState(8);
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    db.settings
      .get("feeding_notify_hour")
      .then((doc) => {
        const h = parseInt(doc?.text ?? "", 10);
        if (h >= 0 && h <= 23) setHour(h);
      })
      .catch(console.error);
  }, []);

  const saveHour = async (h: number) => {
    setPickerOpen(false);
    const prev = hour;
    setHour(h);
    try {
      await db.settings.set("feeding_notify_hour", { text: String(h) });
    } catch {
      setHour(prev);
      Alert.alert("Xato", "Saqlab bo'lmadi");
    }
  };

  return (
    <View className="flex-1">
      <Pressable
        onPress={() => setPickerOpen(true)}
        className="flex-row items-center justify-between bg-white px-4 py-3 border-gray-200"
      >
        <Text className="text-gray-700">
          Bildirishnoma vaqti: {String(hour).padStart(2, "0")}:00
        </Text>
        <MaterialIcons name="schedule" size={20} color="#6b7280" />
      </Pressable>
      <View className="bg-white border-t border-gray-100">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 8, gap: 8 }}>
          {templates.map((t) => {
            const active = t.id === selected?.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setSelectedId(t.id)}
                onLongPress={() => openTplModal(t)}
                className={`px-3 py-1.5 rounded-full border ${active ? "bg-orange-500 border-orange-500" : "bg-white border-gray-300"}`}
              >
                <Text className={active ? "text-white font-semibold" : "text-gray-700"}>
                  {t.name}
                  {t.is_default ? " ★" : ""}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            onPress={() => openTplModal(null)}
            className="px-3 py-1.5 rounded-full border border-dashed border-orange-400 flex-row items-center"
            accessibilityLabel="Yangi shablon"
          >
            <MaterialIcons name="add" size={16} color="#f97316" />
            <Text className="text-orange-600">Shablon</Text>
          </Pressable>
        </ScrollView>
        {selected && (
          <View className="flex-row items-center justify-between px-4 pb-2">
            <Text className="text-xs text-gray-500 flex-1">
              {selected.is_default ? "Standart: shablon tanlanmagan partiyalar uchun" : "Partiya sahifasida tayinlanadi"}
            </Text>
            <View className="flex-row gap-2">
              <Pressable onPress={() => openTplModal(selected)} className="p-1.5" accessibilityLabel="Shablon nomini o'zgartirish">
                <MaterialIcons name="edit" size={18} color="#3b82f6" />
              </Pressable>
              {!selected.is_default && (
                <Pressable onPress={() => deleteTemplate(selected)} className="p-1.5" accessibilityLabel="Shablonni o'chirish">
                  <MaterialIcons name="delete" size={18} color="#ef4444" />
                </Pressable>
              )}
            </View>
          </View>
        )}
      </View>
      <Modal visible={!!tplModal} transparent animationType="fade" onRequestClose={() => setTplModal(null)}>
        <Pressable className="flex-1 bg-black/40 justify-center px-8" onPress={() => setTplModal(null)}>
          <Pressable className="bg-white rounded-xl p-4 gap-3" onPress={() => {}}>
            <Text className="text-base font-bold text-gray-800">
              {tplModal?.editing ? "Shablon nomi" : "Yangi shablon"}
            </Text>
            <TextInput
              value={tplName}
              onChangeText={setTplName}
              placeholder="Masalan: Broyler"
              autoFocus
              className="border border-gray-300 rounded-lg px-3 py-2"
            />
            <View className="flex-row justify-end gap-3">
              <Pressable onPress={() => setTplModal(null)} className="px-4 py-2">
                <Text className="text-gray-600">Bekor qilish</Text>
              </Pressable>
              <Pressable onPress={saveTemplate} className="px-4 py-2 bg-orange-500 rounded-lg">
                <Text className="text-white font-semibold">Saqlash</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerOpen(false)}
      >
        <Pressable
          className="flex-1 bg-black/40 justify-center px-8"
          onPress={() => setPickerOpen(false)}
        >
          <View className="bg-white rounded-xl max-h-[70%]">
            <Text className="text-base font-bold text-gray-800 p-4">
              Bildirishnoma vaqti
            </Text>
            <FlatList
              data={Array.from({ length: 24 }, (_, i) => i)}
              keyExtractor={(h) => String(h)}
              initialScrollIndex={Math.max(0, hour - 2)}
              getItemLayout={(_, i) => ({
                length: 48,
                offset: 48 * i,
                index: i,
              })}
              renderItem={({ item: h }) => (
                <Pressable
                  onPress={() => saveHour(h)}
                  className={`h-12 justify-center px-4 ${h === hour ? "bg-orange-50" : ""}`}
                >
                  <Text
                    className={
                      h === hour ? "text-orange-700 font-bold" : "text-gray-700"
                    }
                  >
                    {String(h).padStart(2, "0")}:00
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>
      <SimpleCrudScreen<WithId<FeedingStep>, FeedingFormValues>
        title="Boqish tartibi"
        items={visibleSteps}
        loading={loading}
        emptyForm={emptyForm}
        fields={[
          {
            name: "day",
            placeholder: "Kun",
            keyboardType: "numeric",
            required: true,
            requiredMessage: "Kunni kiriting",
          },
          {
            name: "title",
            placeholder: "Vazifa",
            required: true,
            requiredMessage: "Vazifani kiriting",
          },
          { name: "note", placeholder: "Izoh (ixtiyoriy)", multiline: true },
        ]}
        toForm={(s) => ({
          day: String(s.day),
          title: s.title,
          note: s.note || "",
        })}
        validate={(v) =>
          parseFeedingDay(v.day) == null
            ? "Kun 1 yoki undan katta butun son bo'lishi kerak"
            : null
        }
        fromForm={(v, editing) => ({
          template_id: editing?.template_id ?? selected?.id,
          day: parseFeedingDay(v.day) as number,
          title: v.title.trim(),
          note: v.note.trim() || null,
        })}
        collection={db.feeding_steps}
        modalTitle={(e) => (e ? "Tahrirlash" : "Yangi qadam")}
        deleteMessage="Haqiqatdan ham bu qadamni o'chirmoqchimisiz?"
        renderItem={(item, { edit, remove }) => (
          <Card className="mb-3">
            <View className="flex-row justify-between items-center">
              <View className="flex-1 flex-row items-start gap-3">
                <View className="bg-orange-100 rounded-full px-3 py-1">
                  <Text className="text-orange-700 font-bold">
                    {item.day}-kun
                  </Text>
                </View>
                <View className="flex-1">
                  <Text className="text-base font-bold text-gray-800">
                    {item.title}
                  </Text>
                  {item.note ? (
                    <Text className="text-gray-500">{item.note}</Text>
                  ) : null}
                </View>
              </View>
              <View className="flex-row gap-2">
                <Pressable
                  onPress={edit}
                  className="p-2 bg-blue-50 rounded-full"
                >
                  <MaterialIcons name="edit" size={20} color="#3b82f6" />
                </Pressable>
                <Pressable
                  onPress={remove}
                  className="p-2 bg-red-50 rounded-full"
                >
                  <MaterialIcons name="delete" size={20} color="#ef4444" />
                </Pressable>
              </View>
            </View>
          </Card>
        )}
      />
    </View>
  );
}

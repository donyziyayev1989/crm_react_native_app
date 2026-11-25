import Card from "@/components/Card";
import SimpleCrudScreen from "@/components/SimpleCrudScreen";
import { FeedingStep, WithId } from "@/interfaces";
import db from "@/services/database";
import { orderBy } from "@/services/query";
import { parseFeedingDay } from "@/utils/feeding";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import React, { useEffect, useState } from "react";
import { Alert, FlatList, Modal, Pressable, Text, View } from "react-native";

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
        items={steps}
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
        fromForm={(v) => ({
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

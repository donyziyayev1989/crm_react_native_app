import { useFeedingTemplates, useLotFeedingMap } from "@/hooks/useFeedingConfig";
import { FeedingLogRow, FeedingStep, WithId } from "@/interfaces";
import { useRefData } from "@/providers/ReferenceData";
import db, { markFeedingDone, watchPendingFeeding } from "@/services/database";
import { orderBy } from "@/services/query";
import { lateDays, lotTemplateId } from "@/utils/feeding";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Modal, Pressable, Text, View } from "react-native";

/** Bugungi sana (Toshkent, UTC+5) YYYY-MM-DD */
const todayTashkent = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);

/** Qo'ng'iroqcha: barcha partiyalarning bajarilmagan boqish vazifalari soni va ro'yxati */
export default function FeedingBell() {
  const { lots } = useRefData();
  const [log, setLog] = useState<FeedingLogRow[]>([]);
  const [steps, setSteps] = useState<WithId<FeedingStep>[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const templates = useFeedingTemplates();
  const lotCfg = useLotFeedingMap();

  useEffect(() => watchPendingFeeding(null, setLog), []);
  useEffect(() => {
    const unsub = db.feeding_steps.watch(
      (data) => setSteps(data as WithId<FeedingStep>[]),
      orderBy("day", "asc"),
    );
    return () => unsub();
  }, []);

  const rows = useMemo(() => {
    const stepById = new Map(steps.map((s) => [s.id, s]));
    const lotById = new Map(lots.map((l) => [l.id, l]));
    return log
      .map((l) => ({ l, step: stepById.get(l.step_id), lotName: lotById.get(l.lot_id)?.name ?? "—" }))
      // Partiya shabloni almashtirilgan bo'lsa, eski shablon vazifalari ko'rsatilmaydi
      .filter(
        (r): r is { l: FeedingLogRow; step: WithId<FeedingStep>; lotName: string } =>
          !!r.step && r.step.template_id === lotTemplateId(lotCfg.get(r.l.lot_id), templates),
      )
      .sort((a, b) => a.l.first_sent_on.localeCompare(b.l.first_sent_on) || a.step.day - b.step.day);
  }, [log, steps, lots, lotCfg, templates]);

  const today = todayTashkent();
  const key = (l: FeedingLogRow) => `${l.lot_id}:${l.step_id}`;

  const confirmDone = (l: FeedingLogRow, title: string, lotName: string) => {
    Alert.alert("Bajarildi", `${lotName}: "${title}" bajarildi deb belgilansinmi?`, [
      { text: "Yo'q", style: "cancel" },
      {
        text: "Ha",
        onPress: async () => {
          setBusy(key(l));
          try {
            await markFeedingDone(l.lot_id, l.step_id);
            setLog((cur) => cur.filter((x) => key(x) !== key(l)));
          } catch {
            Alert.alert("Xato", "Saqlab bo'lmadi");
          } finally {
            setBusy(null);
          }
        },
      },
    ]);
  };

  return (
    <>
      <Pressable className="p-3" onPress={() => setOpen(true)} accessibilityLabel="Bajarilmagan vazifalar">
        <MaterialIcons name="notifications" size={24} color="#6b7280" />
        {rows.length > 0 && (
          <View className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 items-center justify-center">
            <Text className="text-white text-[11px] font-bold">{rows.length > 99 ? "99+" : rows.length}</Text>
          </View>
        )}
      </Pressable>

      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View className="flex-1 bg-gray-50">
          <View className="flex-row items-center justify-between px-4 pt-12 pb-3 bg-white border-b border-gray-200">
            <Text className="text-lg font-bold text-gray-800">Bajarilmagan vazifalar ({rows.length})</Text>
            <Pressable onPress={() => setOpen(false)} className="p-2" accessibilityLabel="Yopish">
              <MaterialIcons name="close" size={24} color="#374151" />
            </Pressable>
          </View>
          <FlatList
            data={rows}
            keyExtractor={(r) => key(r.l)}
            contentContainerStyle={{ padding: 12, gap: 8 }}
            ListEmptyComponent={
              <Text className="text-center text-gray-500 mt-10">Bajarilmagan vazifa yo&apos;q</Text>
            }
            renderItem={({ item: { l, step, lotName } }) => {
              const late = lateDays(l.first_sent_on, today);
              return (
                <Pressable
                  disabled={busy === key(l)}
                  onPress={() => confirmDone(l, step.title, lotName)}
                  className="bg-white rounded-xl p-3 flex-row items-center"
                  style={{ opacity: busy === key(l) ? 0.5 : 1 }}
                >
                  <View className="flex-1 pr-2">
                    <Text className="text-xs text-indigo-600 font-semibold">{lotName} partiya</Text>
                    <Text className="text-base text-gray-800 font-semibold">
                      {step.day}-kun · {step.title}
                    </Text>
                    {!!step.note && <Text className="text-gray-500">{step.note}</Text>}
                    {late > 0 && <Text className="text-red-500 text-xs mt-0.5">{late} kun kechikdi</Text>}
                  </View>
                  <MaterialIcons name="check-circle-outline" size={26} color="#22c55e" />
                </Pressable>
              );
            }}
          />
        </View>
      </Modal>
    </>
  );
}

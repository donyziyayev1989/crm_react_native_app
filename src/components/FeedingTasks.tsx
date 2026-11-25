import Card from "@/components/Card";
import { FeedingLogRow, FeedingStep, WithId } from "@/interfaces";
import db, { markFeedingDone, watchPendingFeeding } from "@/services/database";
import { orderBy } from "@/services/query";
import { lateDays } from "@/utils/feeding";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";

/** Bugungi sana (Toshkent, UTC+5) YYYY-MM-DD */
const todayTashkent = () => new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);

/** Partiyaning bajarilmagan boqish vazifalari; yo'q bo'lsa "Bajarilmagan vazifa yo'q" ko'rsatiladi */
export default function FeedingTasks({
  lotId,
  onCount,
}: {
  lotId: string;
  onCount?: (n: number) => void;
}) {
  const [log, setLog] = useState<FeedingLogRow[]>([]);
  const [steps, setSteps] = useState<WithId<FeedingStep>[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => watchPendingFeeding(lotId, setLog), [lotId]);
  useEffect(() => {
    const unsub = db.feeding_steps.watch(
      (data) => setSteps(data as WithId<FeedingStep>[]),
      orderBy("day", "asc"),
      orderBy("sort", "asc"),
    );
    return () => unsub();
  }, []);

  const rows = useMemo(() => {
    const byId = new Map(steps.map((s) => [s.id, s]));
    return log
      .map((l) => ({ l, step: byId.get(l.step_id) }))
      .filter((r): r is { l: FeedingLogRow; step: WithId<FeedingStep> } => !!r.step)
      .sort((a, b) => a.step.day - b.step.day);
  }, [log, steps]);

  useEffect(() => {
    onCount?.(rows.length);
  }, [rows.length, onCount]);

  const today = todayTashkent();

  const done = async (stepId: string) => {
    setBusy(stepId);
    try {
      await markFeedingDone(lotId, stepId);
      setLog((cur) => cur.filter((l) => l.step_id !== stepId));
    } catch {
      Alert.alert("Xato", "Saqlab bo'lmadi");
    } finally {
      setBusy(null);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 24 }}>
      <Card>
        <Text className="text-base font-bold text-gray-800 mb-2">Boqish vazifalari</Text>
        {rows.length === 0 && (
          <Text className="text-gray-500">Bajarilmagan vazifa yo&apos;q</Text>
        )}
        {rows.map(({ l, step }) => {
          const late = lateDays(l.first_sent_on, today);
          return (
            <View key={l.step_id} className="flex-row items-center justify-between py-2">
              <Text className="flex-1 text-gray-700 pr-2">
                {step.day}-kun · {step.title}
                {late > 0 ? ` · ${late} kun kechikdi` : ""}
              </Text>
              <Pressable
                disabled={busy === l.step_id}
                onPress={() => done(l.step_id)}
                className="bg-green-500 rounded-lg px-3 py-2"
                style={{ opacity: busy === l.step_id ? 0.5 : 1 }}
              >
                <Text className="text-white font-semibold">Bajarildi</Text>
              </Pressable>
            </View>
          );
        })}
      </Card>
    </ScrollView>
  );
}

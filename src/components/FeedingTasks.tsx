import Card from "@/components/Card";
import { useFeedingTemplates } from "@/hooks/useFeedingConfig";
import { FeedingLogRow, FeedingStep, LotFeeding, WithId } from "@/interfaces";
import { useRefData } from "@/providers/ReferenceData";
import db, { markFeedingDone, watchPendingFeeding } from "@/services/database";
import { orderBy } from "@/services/query";
import { lateDays, lotTemplateId } from "@/utils/feeding";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import React, { useEffect, useMemo, useState } from "react";
import { Alert, FlatList, Modal, Pressable, ScrollView, Text, View } from "react-native";

type Option = { value: string | number | null; label: string };
type PickerKind = "template" | "responsible" | "hour";

const hh = (h: number) => `${String(h).padStart(2, "0")}:00`;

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
  const { users } = useRefData();
  const templates = useFeedingTemplates();
  const [cfg, setCfg] = useState<LotFeeding | null>(null);
  const [globalHour, setGlobalHour] = useState(8);
  const [picker, setPicker] = useState<PickerKind | null>(null);

  useEffect(() => db.lot_feeding.watchDoc(lotId, (d) => setCfg(d as LotFeeding | null)), [lotId]);
  useEffect(() => {
    db.settings
      .get("feeding_notify_hour")
      .then((doc) => {
        const h = parseInt(doc?.text ?? "", 10);
        if (h >= 0 && h <= 23) setGlobalHour(h);
      })
      .catch(console.error);
  }, []);

  const templateId = lotTemplateId(cfg ?? undefined, templates);
  const templateName = templates.find((t) => t.id === templateId)?.name ?? "—";
  const responsible = users.find((u) => u.id === cfg?.responsible_id);

  const saveCfg = async (patch: Partial<LotFeeding>) => {
    setPicker(null);
    const next: LotFeeding = {
      template_id: cfg?.template_id ?? null,
      responsible_id: cfg?.responsible_id ?? null,
      notify_hour: cfg?.notify_hour ?? null,
      ...patch,
    };
    const prev = cfg;
    setCfg(next);
    try {
      await db.lot_feeding.set(lotId, next);
    } catch {
      setCfg(prev);
      Alert.alert("Xato", "Saqlab bo'lmadi");
    }
  };

  const options: Record<PickerKind, Option[]> = {
    template: templates.map((t) => ({ value: t.id, label: t.name + (t.is_default ? " (standart)" : "") })),
    responsible: [
      { value: null, label: "Barcha xodimlar" },
      ...users.map((u) => ({ value: u.id, label: u.name || u.email || u.id })),
    ],
    hour: [
      { value: null, label: `Umumiy vaqt (${hh(globalHour)})` },
      ...Array.from({ length: 24 }, (_, h) => ({ value: h, label: hh(h) })),
    ],
  };
  const current: Record<PickerKind, string | number | null> = {
    template: templateId,
    responsible: cfg?.responsible_id ?? null,
    hour: cfg?.notify_hour ?? null,
  };
  const pick = (kind: PickerKind, value: Option["value"]) =>
    saveCfg(
      kind === "template"
        ? { template_id: value as string }
        : kind === "responsible"
          ? { responsible_id: value as string | null }
          : { notify_hour: value as number | null },
    );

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
      .filter(
        (r): r is { l: FeedingLogRow; step: WithId<FeedingStep> } =>
          !!r.step && (!templateId || r.step.template_id === templateId),
      )
      .sort((a, b) => a.step.day - b.step.day);
  }, [log, steps, templateId]);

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
      <Card className="mb-3">
        <Text className="text-base font-bold text-gray-800 mb-1">Boqish sozlamasi</Text>
        {(
          [
            ["template", "Shablon", templateName, "list-alt"],
            ["responsible", "Javobgar", responsible ? responsible.name || responsible.email : "Barcha xodimlar", "person"],
            ["hour", "Eslatma vaqti", hh(cfg?.notify_hour ?? globalHour), "schedule"],
          ] as const
        ).map(([kind, label, value, icon]) => (
          <Pressable key={kind} onPress={() => setPicker(kind)} className="flex-row items-center py-2.5">
            <MaterialIcons name={icon} size={20} color="#6b7280" />
            <Text className="text-gray-500 ml-2 w-28">{label}</Text>
            <Text className="flex-1 text-gray-800 font-semibold" numberOfLines={1}>
              {value}
            </Text>
            <MaterialIcons name="chevron-right" size={20} color="#9ca3af" />
          </Pressable>
        ))}
      </Card>
      <Modal visible={!!picker} transparent animationType="fade" onRequestClose={() => setPicker(null)}>
        <Pressable className="flex-1 bg-black/40 justify-center px-8" onPress={() => setPicker(null)}>
          <View className="bg-white rounded-xl max-h-[70%]">
            <FlatList
              data={picker ? options[picker] : []}
              keyExtractor={(o) => String(o.value)}
              renderItem={({ item: o }) => {
                const active = picker !== null && o.value === current[picker];
                return (
                  <Pressable
                    onPress={() => picker && pick(picker, o.value)}
                    className={`h-12 justify-center px-4 ${active ? "bg-orange-50" : ""}`}
                  >
                    <Text className={active ? "text-orange-700 font-bold" : "text-gray-700"}>{o.label}</Text>
                  </Pressable>
                );
              }}
            />
          </View>
        </Pressable>
      </Modal>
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

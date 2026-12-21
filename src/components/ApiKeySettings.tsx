// Profil: xodimning shaxsiy Gemini API kaliti (ovozli yordamchi uchun). Kalit serverda saqlanadi,
// ilovaga faqat maskalangan ko'rinishi qaytadi.
import Card from "@/components/Card";
import { clearApiKey, getApiKeyStatus, saveApiKey } from "@/services/voiceAgent";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking, Pressable, Text, TextInput, View } from "react-native";

export default function ApiKeySettings() {
  const [masked, setMasked] = useState<string | null>(null);
  const [shared, setShared] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState("");

  useEffect(() => {
    getApiKeyStatus()
      .then((s) => {
        setMasked(s.masked);
        setShared(s.shared);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    if (!key.trim()) return;
    setBusy(true);
    try {
      const r = await saveApiKey(key.trim());
      setMasked(r.masked);
      setKey("");
      Alert.alert("Saqlandi", "Ovozli yordamchi endi sizning kalitingizdan foydalanadi.");
    } catch (e: any) {
      Alert.alert("Xatolik", e?.message ?? "Kalitni saqlab bo'lmadi");
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert("Kalitni o'chirish", "Umumiy kalitga qaytilsinmi?", [
      { text: "Bekor", style: "cancel" },
      {
        text: "O'chirish",
        style: "destructive",
        onPress: async () => {
          setBusy(true);
          try {
            await clearApiKey();
            setMasked(null);
          } catch (e: any) {
            Alert.alert("Xatolik", e?.message ?? "O'chirib bo'lmadi");
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  return (
    <Card>
      <View className="gap-3">
        <View className="flex-row items-center gap-2">
          <MaterialIcons name="vpn-key" size={20} color="#6366f1" />
          <Text className="text-base font-bold text-gray-900">Gemini API kalit</Text>
        </View>
        <Text className="text-sm text-gray-500">
          Ovozli yordamchi uchun shaxsiy kalit. Kiritsangiz so'rovlaringiz umumiy limitni sarflamaydi.
          {!shared && " Serverda umumiy kalit yo'q — yordamchi faqat shaxsiy kalit bilan ishlaydi."}
        </Text>

        {loading ? (
          <ActivityIndicator color="#6366f1" />
        ) : masked ? (
          <View className="flex-row items-center justify-between rounded-xl bg-green-50 px-3 py-3">
            <View className="flex-row items-center gap-2">
              <MaterialIcons name="check-circle" size={18} color="#16a34a" />
              <Text className="font-mono text-gray-800">{masked}</Text>
            </View>
            <Pressable onPress={remove} disabled={busy} hitSlop={8} accessibilityLabel="Kalitni o'chirish">
              <MaterialIcons name="delete-outline" size={22} color="#ef4444" />
            </Pressable>
          </View>
        ) : (
          <Text className="text-sm text-gray-700">Hozir: umumiy kalit ishlatilmoqda</Text>
        )}

        <TextInput
          className="rounded-xl border border-gray-200 bg-white px-3 py-3 text-base text-gray-900"
          placeholder={masked ? "Yangi kalit bilan almashtirish" : "AIza..."}
          placeholderTextColor="#9ca3af"
          value={key}
          onChangeText={setKey}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          editable={!busy}
        />
        <Pressable
          onPress={save}
          disabled={busy || !key.trim()}
          className={`flex-row items-center justify-center gap-2 rounded-xl bg-indigo-500 p-3 ${busy || !key.trim() ? "opacity-50" : ""}`}
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text className="font-semibold text-white">Tekshirish va saqlash</Text>}
        </Pressable>
        <Pressable onPress={() => Linking.openURL("https://aistudio.google.com/apikey")}>
          <Text className="text-center text-sm text-indigo-600">Kalit olish: aistudio.google.com/apikey</Text>
        </Pressable>
      </View>
    </Card>
  );
}

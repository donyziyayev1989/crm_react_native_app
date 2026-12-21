import Select from "@/components/Select";
import { useRefData } from "@/providers/ReferenceData";
import {
  activeOrderFilterCount,
  emptyOrderFilter,
  ORDER_STATES,
  OrderFilter,
} from "@/utils/orderFilter";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import React, { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

interface Props {
  value: OrderFilter;
  onChange: (next: OrderFilter) => void;
  /** Filtrlangan xaridlar soni */
  resultCount: number;
  totalCount: number;
}

/** Xaridlarni qidirish va filtrlash paneli (Search.tsx bilan bir xil dizayn) */
const OrderSearch = ({ value, onChange, resultCount, totalCount }: Props) => {
  const { lots, regions, products } = useRefData();
  const [showFilter, setShowFilter] = useState(false);
  const allLots = useMemo(
    () => lots.map((l) => ({ label: l.name, value: l.id })),
    [lots],
  );
  const allRegions = useMemo(
    () => regions.map((r) => ({ label: r.name, value: r.name })),
    [regions],
  );
  const allProducts = useMemo(
    () => products.map((p) => ({ label: p.name, value: p.id })),
    [products],
  );

  const set = (patch: Partial<OrderFilter>) => onChange({ ...value, ...patch });
  const count = activeOrderFilterCount(value);
  const isFiltered = count > 0 || value.q.trim() !== "";

  const chips = [
    value.lotId && {
      key: "lotId",
      label: `Partiya: ${allLots.find((o) => o.value === value.lotId)?.label ?? "—"}`,
    },
    value.region && { key: "region", label: `Viloyat: ${value.region}` },
    value.productId && {
      key: "productId",
      label: `Mahsulot: ${allProducts.find((o) => o.value === value.productId)?.label ?? "—"}`,
    },
    value.state && {
      key: "state",
      label: `Holat: ${ORDER_STATES.find((o) => o.value === value.state)?.label ?? value.state}`,
    },
  ].filter(Boolean) as { key: keyof OrderFilter; label: string }[];

  return (
    <View className="bg-white border-gray-200 pb-2">
      <View className="flex-row items-center px-3 pt-3 gap-2">
        <View className="flex-1 flex-row items-center bg-gray-100 rounded-xl px-3">
          <MaterialIcons name="search" size={22} color="#9ca3af" />
          <TextInput
            placeholder="Mijoz, telefon, tuman yoki izoh"
            placeholderTextColor="#9ca3af"
            value={value.q}
            onChangeText={(q) => set({ q })}
            returnKeyType="search"
            autoCorrect={false}
            className="flex-1 py-3 px-2 text-base text-gray-800"
          />
          {value.q !== "" && (
            <Pressable
              onPress={() => set({ q: "" })}
              hitSlop={10}
              accessibilityLabel="Qidiruvni tozalash"
            >
              <MaterialIcons name="cancel" size={20} color="#9ca3af" />
            </Pressable>
          )}
        </View>
        <Pressable
          onPress={() => setShowFilter((s) => !s)}
          accessibilityLabel="Filtrlar"
          className={`w-12 h-12 rounded-xl items-center justify-center ${
            showFilter || count > 0 ? "bg-indigo-50" : "bg-gray-100"
          }`}
        >
          <MaterialIcons
            name="tune"
            size={22}
            color={showFilter || count > 0 ? "#6366f1" : "#6b7280"}
          />
          {count > 0 && (
            <View className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-indigo-500 items-center justify-center">
              <Text className="text-white text-[11px] font-bold">{count}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {showFilter && (
        <View className="px-3 pt-3 gap-2">
          <Select
            name="lot_id"
            data={allLots}
            search
            placeholder="Partiya"
            searchPlaceholder="Qidirish..."
            maxHeight={300}
            value={value.lotId}
            onChange={(v) => set({ lotId: v })}
          />
          <Select
            name="region_name"
            data={allRegions}
            search
            placeholder="Viloyat"
            searchPlaceholder="Qidirish..."
            maxHeight={300}
            value={value.region}
            onChange={(v) => set({ region: v })}
          />
          <Select
            name="product_id"
            data={allProducts}
            search
            placeholder="Mahsulot"
            searchPlaceholder="Qidirish..."
            maxHeight={300}
            value={value.productId}
            onChange={(v) => set({ productId: v })}
          />
          <Select
            name="state"
            data={ORDER_STATES}
            placeholder="Holat"
            searchPlaceholder=""
            maxHeight={300}
            value={value.state}
            onChange={(v) => set({ state: v })}
          />
        </View>
      )}

      {chips.length > 0 && !showFilter && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingTop: 8,
            gap: 6,
          }}
        >
          {chips.map((c) => (
            <Pressable
              key={c.key}
              onPress={() => set({ [c.key]: "" })}
              className="flex-row items-center bg-indigo-50 rounded-full pl-3 pr-2 py-1.5"
              accessibilityLabel={`${c.label} filtrini olib tashlash`}
            >
              <Text className="text-indigo-700 text-sm">{c.label}</Text>
              <MaterialIcons
                name="close"
                size={16}
                color="#4f46e5"
                style={{ marginLeft: 4 }}
              />
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View className="flex-row items-center justify-between px-3 pt-2">
        <Text className="text-sm text-gray-500">
          {isFiltered
            ? `${resultCount} ta topildi (jami ${totalCount})`
            : `${totalCount} ta xarid`}
        </Text>
        {isFiltered && (
          <Pressable onPress={() => onChange(emptyOrderFilter)} hitSlop={8}>
            <Text className="text-sm font-semibold text-indigo-600">
              Tozalash
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
};

export default OrderSearch;

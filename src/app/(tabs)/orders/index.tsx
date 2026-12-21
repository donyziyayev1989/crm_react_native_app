import Loading from "@/components/Loading";
import OrderList from "@/components/OrderList";
import OrderModal from "@/components/OrderModal";
import OrderSearch from "@/components/OrderSearch";
import { Order, WithId } from "@/interfaces";
import { useRefData } from "@/providers/ReferenceData";
import db, { orderBy } from "@/services/database";
import {
  emptyOrderFilter,
  filterOrders,
  OrderFilter,
} from "@/utils/orderFilter";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { callPhone, openTelegram } from "@utils/actions";
import { Stack, useRouter } from "expo-router";
import React, { useDeferredValue, useEffect, useMemo, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";

const PAGE_SIZE = 50;

/**
 * Barcha Buyurtmalar ro'yxati (Buyurtmalar tab-i uchun)
 */
const AllOrders = () => {
  const [orders, setOrders] = useState<WithId<Order>[]>([]);
  const [limitCount, setLimitCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const { customers, products, users, lots } = useRefData();
  const router = useRouter();

  const [editLine, setEditLine] = useState<WithId<Order> | null>(null);
  const [addLineModal, setAddLineModal] = useState(false);

  const [filter, setFilter] = useState<OrderFilter>(emptyOrderFilter);
  const deferred = useDeferredValue(filter);

  // Barcha xaridlar (qidiruv xotirada ishlaydi); watch keshdan, ekranga N tasi chiqadi.
  useEffect(() => {
    const unsub = db.orders.watch(
      (data) => {
        setOrders(data as WithId<Order>[]);
        setLoading(false);
      },
      orderBy("date", "desc"),
    );
    return unsub;
  }, []);

  const customersById = useMemo(
    () => new Map(customers.map((c) => [c.id, c])),
    [customers],
  );
  const results = useMemo(
    () => filterOrders(orders, deferred, customersById),
    [orders, deferred, customersById],
  );
  // Filtr o'zgarsa sahifalashni boshidan boshlaymiz
  useEffect(() => setLimitCount(PAGE_SIZE), [deferred]);
  const visible = useMemo(
    () => results.slice(0, limitCount),
    [results, limitCount],
  );

  const handleDelete = (order: WithId<Order>) => {
    Alert.alert("O'chirish", "Bu buyurtmani o'chirishni xohlaysizmi?", [
      { text: "Bekor qilish", style: "cancel" },
      {
        text: "O'chirish",
        style: "destructive",
        onPress: async () => {
          try {
            await db.orders.delete(order.id);
          } catch {
            Alert.alert("Xato", "Buyurtmani o'chirishda xatolik yuz berdi");
          }
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <Stack.Screen
        options={{
          headerTitle: "Barcha xaridlar",
          headerRight: () => (
            <Pressable
              onPress={() => {
                setEditLine(null);
                setAddLineModal(true);
              }}
              className="p-3"
            >
              <MaterialIcons name="add-circle" size={28} color="#6366f1" />
            </Pressable>
          ),
        }}
      />

      <OrderSearch
        value={filter}
        onChange={setFilter}
        resultCount={results.length}
        totalCount={orders.length}
      />

      {loading ? (
        <Loading />
      ) : results.length === 0 ? (
        <View className="flex-1 items-center pt-16 px-6">
          <MaterialIcons name="receipt-long" size={48} color="#d1d5db" />
          <Text className="text-gray-500 mt-3 text-center">
            {orders.length === 0
              ? "Hali xaridlar yo'q"
              : "Bunday xarid topilmadi. Qidiruv yoki filtrlarni o'zgartiring."}
          </Text>
        </View>
      ) : (
        <OrderList
          orders={visible}
          customers={customers}
          products={products}
          lots={lots}
          users={users}
          onEdit={(item) => {
            setEditLine(item);
            setAddLineModal(true);
          }}
          onDelete={handleDelete}
          onCall={callPhone}
          onTelegram={openTelegram}
          onOrderPress={(id) => {
            router.push({
              pathname: "/orders/[orderId]",
              params: { orderId: id },
            });
          }}
          ListFooterComponent={
            results.length > limitCount ? (
              <Pressable
                onPress={() => setLimitCount((n) => n + PAGE_SIZE)}
                className="self-center my-4 px-6 py-3 rounded-xl bg-indigo-100"
              >
                <Text className="text-indigo-700 font-semibold">
                  Yana yuklash
                </Text>
              </Pressable>
            ) : null
          }
        />
      )}

      <OrderModal
        visible={addLineModal}
        onClose={() => {
          setAddLineModal(false);
          setEditLine(null);
        }}
        editLine={editLine}
      />
    </View>
  );
};

export default AllOrders;

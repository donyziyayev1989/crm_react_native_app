import Loading from "@/components/Loading";
import { useRefData } from "@/providers/ReferenceData";
import { CustomerFilter, emptyCustomerFilter, filterCustomers } from "@/utils/customerFilter";
import CustomerList from "@components/CustomerList";
import Search from "@components/Search";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import React, { useDeferredValue, useMemo, useState } from "react";
import { Text, View } from "react-native";

const Customers = () => {
  // Barcha mijozlar ilova darajasidagi provider'dan (alohida watch yo'q) — qidiruv xotirada, darhol
  const { customers, loading } = useRefData();
  const [filter, setFilter] = useState<CustomerFilter>(emptyCustomerFilter);
  const deferred = useDeferredValue(filter);
  const results = useMemo(() => filterCustomers(customers, deferred), [customers, deferred]);

  return (
    <View className="flex-1">
      <Search value={filter} onChange={setFilter} resultCount={results.length} totalCount={customers.length} />
      {loading ? (
        <Loading color="#007AFF" />
      ) : results.length === 0 ? (
        <View className="flex-1 items-center pt-16 px-6">
          <MaterialIcons name="person-search" size={48} color="#d1d5db" />
          <Text className="text-gray-500 mt-3 text-center">
            {customers.length === 0 ? "Hali mijozlar yo'q" : "Bunday mijoz topilmadi. Qidiruv yoki filtrlarni o'zgartiring."}
          </Text>
        </View>
      ) : (
        <CustomerList data={results} />
      )}
    </View>
  );
};

export default Customers;

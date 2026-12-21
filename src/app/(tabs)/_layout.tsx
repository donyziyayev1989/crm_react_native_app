import VoiceAssistant from "@/components/VoiceAssistant";
import { VoiceFab } from "@/components/VoiceFab";
import { voiceEvents } from "@/utils/voice_events";
import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Tabs } from "expo-router";
import { StyleSheet, View } from "react-native";

export default function TabLayout() {
  return (
    <>
      <Tabs
        screenOptions={{
          tabBarActiveTintColor: "#6366f1",
          tabBarInactiveTintColor: "gray",
          tabBarStyle: {
            backgroundColor: "#fff",
            borderTopWidth: 0,
            elevation: 10,
            shadowColor: "#555",
            shadowOffset: {
              width: 0,
              height: -4,
            },
            shadowOpacity: 0.1,
            shadowRadius: 5,
          },
          tabBarLabelStyle: {
            fontSize: 12,
            fontWeight: "600",
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: "Bosh sahifa",
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="home" size={size} color={color} />
            ),
          }}
        />

        <Tabs.Screen
          name="orders"
          options={{
            title: "Xaridlar",
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="assignment" size={size} color={color} />
            ),
            headerShown: false,
            href: null,
          }}
        />
        <Tabs.Screen
          name="customers"
          options={{
            title: "Mijozlar",
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="people" size={size} color={color} />
            ),
            headerShown: false,
          }}
        />
        <Tabs.Screen
          name="addOrder"
          options={{
            title: "",
            // Markaz: Gemini uslubidagi ovozli yordamchi. Bosish — panel, uzoq bosish — darhol tinglash.
            tabBarButton: () => (
              <View style={styles.voiceTab}>
                <VoiceFab
                  style={styles.voiceFab}
                  onPress={() => voiceEvents.emit("open")}
                  onLongPress={() => voiceEvents.emit("listen")}
                />
              </View>
            ),
          }}
        />

        <Tabs.Screen
          name="messages/index"
          options={{
            title: "Xabarlar",
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="message" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="lots"
          options={{
            title: "Partiyalar",
            headerShown: false,
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="shopping-cart" size={size} color={color} />
            ),
          }}
        />

        <Tabs.Screen
          name="products/index"
          options={{
            title: "Mahsulotlar",
            href: null,
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="inventory" size={size} color={color} />
            ),
          }}
        />

        <Tabs.Screen
          name="feeding/index"
          options={{
            title: "Boqish tartibi",
            href: null,
            tabBarIcon: ({ color, size }) => <MaterialIcons name="pets" size={size} color={color} />,
          }}
        />

        <Tabs.Screen
          name="tags/index"
          options={{
            title: "Teglar",
            href: null,
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="label" size={size} color={color} />
            ),
          }}
        />

        <Tabs.Screen
          name="profile"
          options={{
            title: "Profile",
            href: null,
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="person" size={size} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="leads"
          options={{
            title: "Leadlar",
            headerShown: false,
            href: null,
            tabBarIcon: ({ color, size }) => (
              <MaterialIcons name="home" size={size} color={color} />
            ),
          }}
        />
      </Tabs>

      <VoiceAssistant />
    </>
  );
}

const styles = StyleSheet.create({
  voiceTab: { flex: 1, alignItems: "center", justifyContent: "center" },
  voiceFab: { top: -12 },
});

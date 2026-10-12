import { useCallback, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "expo-router";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useApiKey, useSession } from "@/components/AuthContext";
import { getApiBasePath, resolveDefaultApiOrigin } from "@/constants/api";
import { registerPushReminders, reminderPermission } from "@/lib/reminders";

const SERVER_STORAGE_KEY = "clarity_api_server_url";
const PRIVACY_PATH = "/privacy";
const TERMS_PATH = "/terms";
const SUPPORT_PATH = "/support";

async function openWeb(path = "") {
  const stored = await AsyncStorage.getItem(SERVER_STORAGE_KEY);
  const origin = (stored || resolveDefaultApiOrigin()).replace(/\/+$/, "");
  if (!origin) return;
  await WebBrowser.openBrowserAsync(`${origin}${path}`);
}

export default function SettingsScreen() {
  const { logout, deleteAccount } = useSession();
  const apiKey = useApiKey();
  const [reminders, setReminders] = useState<"on" | "off" | "unavailable">("off");

  useFocusEffect(
    useCallback(() => {
      void reminderPermission().then(setReminders);
    }, []),
  );

  const enableReminders = async () => {
    const stored = await AsyncStorage.getItem(SERVER_STORAGE_KEY);
    const origin = stored || resolveDefaultApiOrigin();
    if (!origin || !apiKey) return;
    const next = await registerPushReminders(getApiBasePath(origin), apiKey);
    setReminders(next);
    if (next === "off") {
      Alert.alert("Reminders are off", "Turn on notifications for Lock In in Settings.", [
        { text: "Not now", style: "cancel" },
        { text: "Open Settings", onPress: () => void Linking.openSettings() },
      ]);
    }
  };

  const confirmDelete = () => {
    Alert.alert(
      "Delete account?",
      "This permanently deletes your tasks and cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void deleteAccount().catch((err: unknown) => {
              const message = err instanceof Error ? err.message : "Please try again.";
              Alert.alert("Could not delete the account", message);
            });
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      <Text style={styles.title}>Settings</Text>

      <View style={styles.card}>
        <Pressable style={styles.row} onPress={() => void enableReminders()}>
          <Text style={styles.rowTitle}>Reminders</Text>
          <Text style={styles.rowHint}>
            {reminders === "on"
              ? "On. Nudges at 1pm and 5pm, and again when a snoozed task comes back."
              : reminders === "unavailable"
                ? "Needs the installed app on your phone."
                : "Tap to allow notifications on this phone."}
          </Text>
        </Pressable>
        <View style={styles.hairline} />
        <Pressable style={styles.row} onPress={() => void openWeb()}>
          <Text style={styles.rowTitle}>View tasks on the web</Text>
          <Text style={styles.rowHint}>Opens Lock In in Safari</Text>
        </Pressable>
        <View style={styles.hairline} />
        <Pressable style={styles.row} onPress={() => void openWeb(PRIVACY_PATH)}>
          <Text style={styles.rowTitle}>Privacy Policy</Text>
          <Text style={styles.rowHint}>How we handle your voice and tasks</Text>
        </Pressable>
        <View style={styles.hairline} />
        <Pressable style={styles.row} onPress={() => void openWeb(TERMS_PATH)}>
          <Text style={styles.rowTitle}>Terms of Use</Text>
          <Text style={styles.rowHint}>The rules for using Lock In</Text>
        </Pressable>
        <View style={styles.hairline} />
        <Pressable style={styles.row} onPress={() => void openWeb(SUPPORT_PATH)}>
          <Text style={styles.rowTitle}>Support</Text>
          <Text style={styles.rowHint}>Email us if something breaks</Text>
        </Pressable>
        <View style={styles.hairline} />
        <Pressable style={styles.row} onPress={logout}>
          <Text style={styles.rowTitle}>Log out</Text>
          <Text style={styles.rowHint}>Sign out on this phone. Your tasks stay in your account.</Text>
        </Pressable>
        <View style={styles.hairline} />
        <Pressable style={styles.row} onPress={confirmDelete}>
          <Text style={[styles.rowTitle, styles.danger]}>Delete account</Text>
          <Text style={styles.rowHint}>Permanently remove your account and all tasks</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#fff3e6", paddingHorizontal: 24 },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 28,
    color: "#3a241e",
    marginTop: 12,
    marginBottom: 24,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#f5d5c4",
    overflow: "hidden",
  },
  row: { paddingHorizontal: 16, paddingVertical: 16 },
  rowTitle: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 16,
    color: "#3a241e",
  },
  rowHint: {
    fontFamily: "Inter_400Regular",
    fontSize: 13,
    color: "#a06d62",
    marginTop: 4,
    lineHeight: 18,
  },
  hairline: { height: 1, backgroundColor: "#f5d5c4", marginLeft: 16 },
  danger: { color: "#c0392b" },
});

import { router } from "expo-router";
import { Download, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { api } from "@/api";
import { AppText, Button, Card, ErrorText, Screen, TextField } from "@/components";
import { useTranslation } from "@/i18n";
import { exportMyData } from "@/lib/exportData";
import { useLearning } from "@/store/learning";
import { useSession } from "@/store/session";
import { useSubscription } from "@/store/subscription";

const WORD = "SUPPRIMER";

/** Suppression définitive du compte et de toutes les données (serveur et téléphone). */
export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const demo = useSession((s) => s.demo);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      if (!demo) await api.deleteAccount();
      useSubscription.getState().clear();
      useLearning.setState({ lessons: {}, celebrated: [] });
      await useSession.getState().signOut();
      router.replace("/");
    } catch {
      setError(t("delete.need_internet"));
      setBusy(false);
    }
  };

  return (
    <Screen title={t("delete.title")} back subtitle={null} speech={t("delete.warning")}>
      <Card style={{ gap: 8 }}>
        <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold" }}>{t("delete.warning")}</AppText>
        {(["sales", "debts", "shop", "login"] as const).map((k) => (
          <View key={k} style={{ flexDirection: "row", gap: 8 }}>
            <AppText>•</AppText>
            <AppText style={{ flex: 1 }}>{t(`delete.what_${k}`)}</AppText>
          </View>
        ))}
        <AppText variant="bodySm" color="textSecondary">{t("delete.final")}</AppText>
      </Card>
      <Button variant="soft" icon={Download} label={t("delete.export_first")} onPress={() => void exportMyData().catch(() => setError(t("common.error_generic")))} />
      <TextField testID="delete-confirm" label={t("delete.type", { word: WORD })} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
      <Button
        testID="delete-account"
        variant="danger"
        icon={Trash2}
        label={t("delete.confirm")}
        disabled={typed.trim().toUpperCase() !== WORD}
        loading={busy}
        onPress={() => void remove()}
      />
      <ErrorText>{error}</ErrorText>
    </Screen>
  );
}

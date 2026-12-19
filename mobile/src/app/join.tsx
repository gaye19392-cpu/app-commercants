import { router } from "expo-router";
import { KeyRound, ShieldCheck } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, CodeBoxes, ErrorText, Notice, Screen, TextField } from "@/components";
import { codeReady, INVITE_CODE_LENGTH, joinError, normalizeCode } from "@/domain/staff";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { useSession } from "@/store/session";
import { syncNow } from "@/sync/controller";

/** Employé : rejoindre la boutique du patron avec le code qu'il a reçu. */
export default function JoinScreen() {
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const join = async () => {
    setBusy(true);
    setError(null);
    try {
      await useSession.getState().joinShop(code);
      haptic.success();
      void syncNow(); // stock, clients et dettes de la boutique arrivent sur le téléphone
      router.dismissTo("/");
    } catch (e) {
      haptic.error();
      setError(t(`staff.join_${joinError(e)}`));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title={t("staff.join_title")}
      back
      speech={t("staff.join_speech")}
      footer={
        <View style={{ gap: 6 }}>
          <ErrorText>{error}</ErrorText>
          <Button testID="join-submit" label={t("staff.join")} disabled={!codeReady(code)} loading={busy} onPress={() => void join()} />
        </View>
      }
    >
      <AppText variant="h2">{t("staff.join_heading")}</AppText>
      <AppText variant="bodyMd" color="textSecondary">{t("staff.join_text")}</AppText>
      <TextField
        testID="join-code"
        label={t("staff.code")}
        value={code}
        onChangeText={(v) => setCode(normalizeCode(v))}
        placeholder="K7P3QX"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={12}
        returnKeyType="go"
        onSubmitEditing={() => codeReady(code) && void join()}
      />
      <View style={{ alignItems: "center" }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <CodeBoxes length={Math.max(INVITE_CODE_LENGTH, code.length)} value={code} />
      </View>
      <Notice icon={KeyRound}>{t("staff.join_hint")}</Notice>
      <Notice icon={ShieldCheck} tone="infoSoft" color="info">{t("staff.join_privacy")}</Notice>
    </Screen>
  );
}

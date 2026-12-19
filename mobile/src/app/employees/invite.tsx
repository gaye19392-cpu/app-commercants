import { router } from "expo-router";
import { Check, Share2, ShieldCheck, ShoppingCart } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, ChoiceCard, CodeBoxes, ErrorText, Notice, Screen, TextField } from "@/components";
import type { InviteOut, MemberRole } from "@/api";
import { useTeam } from "@/data/team";
import { daysLeft, teamError } from "@/domain/staff";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { shareInvite } from "@/lib/shareInvite";
import { useSession } from "@/store/session";

/** Inviter un employé : son nom, son rôle, puis un code à lui donner (valable 7 jours). */
export default function InviteScreen() {
  const { t } = useTranslation();
  const shopName = useSession((s) => s.shop?.name ?? "");
  const [name, setName] = useState("");
  const [role, setRole] = useState<MemberRole>("seller");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invite, setInvite] = useState<InviteOut | null>(null);

  const create = async () => {
    if (!name.trim()) return setError(t("staff.name_required"));
    setBusy(true);
    setError(null);
    try {
      setInvite(await useTeam.getState().invite({ name: name.trim(), role }));
      haptic.success();
    } catch (e) {
      haptic.error();
      setError(t(`staff.error_${teamError(e)}`));
    } finally {
      setBusy(false);
    }
  };

  if (invite) {
    return (
      <Screen
        title={t("staff.code_title")}
        back
        speech={t("staff.code_speech", { name: invite.name, code: invite.code.split("").join(" ") })}
        footer={
          <View style={{ gap: 10 }}>
            <Button testID="invite-share" icon={Share2} label={t("staff.share_code")} onPress={() => shareInvite(invite, shopName)} />
            <Button testID="invite-done" variant="secondary" label={t("staff.done")} onPress={() => router.back()} />
          </View>
        }
      >
        <View style={{ alignItems: "center", gap: 14, paddingVertical: 12 }}>
          <AppText variant="h2" align="center">{t("staff.code_for", { name: invite.name })}</AppText>
          <View accessible accessibilityLabel={t("staff.code_a11y", { code: invite.code.split("").join(" ") })} testID="invite-code">
            <CodeBoxes length={invite.code.length} value={invite.code} />
          </View>
          <AppText variant="bodySm" color="textSecondary" align="center">
            {t("staff.expires_in", { count: daysLeft(invite.expires_at) })}
          </AppText>
        </View>
        <Notice icon={Check}>{t("staff.code_steps")}</Notice>
      </Screen>
    );
  }

  return (
    <Screen
      title={t("staff.invite")}
      back
      speech={t("staff.invite_speech")}
      footer={
        <View style={{ gap: 6 }}>
          <ErrorText>{error}</ErrorText>
          <Button testID="invite-create" label={t("staff.create_code")} loading={busy} onPress={() => void create()} />
        </View>
      }
    >
      <TextField
        testID="invite-name"
        label={t("staff.name")}
        value={name}
        onChangeText={setName}
        placeholder={t("staff.name_placeholder")}
        maxLength={80}
        autoCapitalize="words"
        returnKeyType="done"
      />
      <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold" }}>{t("staff.role")}</AppText>
      <ChoiceCard
        testID="invite-role-seller"
        icon={ShoppingCart}
        title={t("staff.role_seller")}
        secondary={t("staff.seller_can")}
        selected={role === "seller"}
        onPress={() => setRole("seller")}
      />
      <ChoiceCard
        testID="invite-role-manager"
        icon={ShieldCheck}
        title={t("staff.role_manager")}
        secondary={t("staff.manager_can")}
        selected={role === "manager"}
        onPress={() => setRole("manager")}
      />
      <Notice icon={Check}>{t("staff.invite_hint")}</Notice>
    </Screen>
  );
}

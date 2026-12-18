import { router, useLocalSearchParams } from "expo-router";
import { Trash2 } from "lucide-react-native";
import { useState } from "react";

import { AppText, Button, ErrorText, Screen, TextField } from "@/components";
import { createSupplier, loadSupplierCard, removeSupplier, setPickedSupplier, updateSupplier } from "@/data/suppliers";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatLocalPhone, isValidSenegalMobile } from "@/lib/format";
import { useSession } from "@/store/session";

/** Nouveau fournisseur, ou modification (paramètre id). */
export default function SupplierFormScreen() {
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  // pick : ouvert depuis un autre écran (réassort) ; on y revient avec le fournisseur choisi.
  const { id, pick } = useLocalSearchParams<{ id?: string; pick?: string }>();
  const [existing] = useState(() => (id ? loadSupplierCard(shopId, id) : null));
  const s = existing?.supplier ?? null;
  const [name, setName] = useState(s?.name ?? "");
  const [phone, setPhone] = useState(s?.phone ? s.phone.replace(/^\+221/, "") : "");
  const [notes, setNotes] = useState(s?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const digits = phone.replace(/\D/g, "");
    if (!name.trim()) return setError(t("suppliers.name_required"));
    if (digits && !isValidSenegalMobile(digits)) return setError(t("suppliers.phone_invalid"));
    const fields = { name, phone: digits ? `+221${digits}` : null, notes };
    haptic.success();
    if (s) {
      updateSupplier(s.id, fields);
      router.back();
    } else {
      const newId = createSupplier({ shopId, ...fields });
      if (pick === "1") {
        setPickedSupplier(newId);
        router.back();
      } else {
        router.replace({ pathname: "/supplier/[id]", params: { id: newId } });
      }
    }
  };

  const remove = () => {
    if (!s) return;
    if (!removeSupplier(s.id)) return setError(t("suppliers.remove_blocked"));
    router.dismissTo("/supplier");
  };

  return (
    <Screen
      title={s ? t("suppliers.form_title_edit") : t("suppliers.new")}
      back
      speech={t("suppliers.name")}
      footer={<Button testID="supplier-save" label={t("suppliers.save")} onPress={save} />}
    >
      <TextField
        testID="supplier-name"
        label={t("suppliers.name")}
        placeholder={t("suppliers.name_placeholder")}
        value={name}
        onChangeText={setName}
        autoCapitalize="words"
        maxLength={80}
      />
      <TextField
        testID="supplier-phone"
        label={t("suppliers.phone")}
        value={formatLocalPhone(phone)}
        onChangeText={(v) => setPhone(v.replace(/\D/g, "").slice(0, 9))}
        keyboardType="phone-pad"
        placeholder="77 123 45 67"
      />
      <TextField
        testID="supplier-notes"
        label={t("suppliers.notes")}
        placeholder={t("suppliers.notes_placeholder")}
        value={notes}
        onChangeText={setNotes}
        maxLength={200}
      />
      <ErrorText>{error}</ErrorText>
      {s && existing?.owed === 0 ? (
        <Button testID="supplier-remove" variant="ghost" size="md" icon={Trash2} label={t("suppliers.remove")} onPress={remove} />
      ) : null}
      {s && existing && existing.owed !== 0 ? (
        <AppText variant="caption" color="textSecondary" style={{ textAlign: "center" }}>{t("suppliers.remove_blocked")}</AppText>
      ) : null}
    </Screen>
  );
}

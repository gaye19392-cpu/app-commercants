import { router, useLocalSearchParams } from "expo-router";
import { FileText, Plus } from "lucide-react-native";
import { useState } from "react";

import { AppText, Button, EmptyState, InvoiceCard, Screen, Segmented } from "@/components";
import { useInvoices } from "@/data/invoices";
import type { InvoiceKind } from "@/domain/invoices";
import { useTranslation } from "@/i18n";
import { useSession } from "@/store/session";

/** Devis et factures : la liste de chaque sorte, et un bouton pour en créer. */
export default function InvoicesScreen() {
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const params = useLocalSearchParams<{ kind?: InvoiceKind }>();
  const [kind, setKind] = useState<InvoiceKind>(params.kind === "invoice" ? "invoice" : "quote");
  const list = useInvoices(shop.id, kind);

  return (
    <Screen
      title={t("invoices.title")}
      back
      speech={t("invoices.speech")}
      footer={
        <Button
          testID="invoices-new"
          icon={Plus}
          label={t(kind === "quote" ? "invoices.new_quote" : "invoices.new_invoice")}
          onPress={() => router.push({ pathname: "/invoices/edit", params: { kind } })}
        />
      }
    >
      <Segmented<InvoiceKind>
        value={kind}
        onChange={setKind}
        options={[
          { value: "quote", label: t("invoices.tab_quotes") },
          { value: "invoice", label: t("invoices.tab_invoices") },
        ]}
      />
      {list.length === 0 ? (
        <EmptyState icon={FileText} title={t(kind === "quote" ? "invoices.empty_quotes" : "invoices.empty_invoices")} text={t("invoices.empty_text")} />
      ) : (
        list.map((inv) => <InvoiceCard key={inv.id} invoice={inv} onPress={() => router.push({ pathname: "/invoices/[id]", params: { id: inv.id } })} />)
      )}
      {list.length > 0 ? (
        <AppText variant="caption" color="textSecondary" align="center">{t("invoices.hint")}</AppText>
      ) : null}
    </Screen>
  );
}

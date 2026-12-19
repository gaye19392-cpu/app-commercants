import { useMemo, useState } from "react";

import { AppText, Card, ListRow, Notice, Screen, SearchBar } from "@/components";
import { useBroadcastCustomers } from "@/data/broadcast";
import { setPromoConsent } from "@/data/debts";
import { useTranslation } from "@/i18n";
import { formatPhone } from "@/lib/format";
import { useSession } from "@/store/session";

/** Accord des clients : cocher ceux qui acceptent les promos (et décocher ceux qui disent STOP). */
export default function BroadcastConsentScreen() {
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const people = useBroadcastCustomers(shop.id);
  const [search, setSearch] = useState("");
  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people
      .filter((c) => c.phone && (!q || c.name.toLowerCase().includes(q) || c.phone.includes(q.replace(/\s/g, ""))))
      .sort((a, b) => Number(b.promoConsent) - Number(a.promoConsent) || a.name.localeCompare(b.name, "fr"));
  }, [people, search]);

  return (
    <Screen title={t("broadcast.consent_title")} back speech={t("broadcast.consent_text")}>
      <Notice>{t("broadcast.consent_text")}</Notice>
      <SearchBar testID="consent-search" value={search} onChange={setSearch} placeholder={t("broadcast.consent_search")} />
      {list.length === 0 ? (
        <AppText variant="bodySm" color="textSecondary">{t("broadcast.consent_empty")}</AppText>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {list.map((c, i) => (
            <ListRow
              key={c.id}
              testID={`consent-${c.id}`}
              label={`${c.name} · ${formatPhone(c.phone!)}`}
              toggle={{ value: c.promoConsent, onChange: (v) => setPromoConsent(c.id, v) }}
              last={i === list.length - 1}
            />
          ))}
        </Card>
      )}
      <AppText variant="caption" color="textSecondary">{t("broadcast.consent_no_phone")}</AppText>
    </Screen>
  );
}

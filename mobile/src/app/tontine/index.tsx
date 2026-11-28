import { router } from "expo-router";
import { HandCoins, Plus } from "lucide-react-native";

import { AppText, Button, Card, EmptyState, Screen } from "@/components";
import { useTontines } from "@/data/tontines";
import { todayIso } from "@/domain/debts";
import { currentRound, dueDates, lateContributions, roundSummary } from "@/domain/tontine";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useSession } from "@/store/session";

/** Module 7 · Mes tontines. */
export default function TontinesScreen() {
  const { t } = useTranslation();
  const shopId = useSession((s) => s.shop!.id);
  const { list, members, paid } = useTontines(shopId);
  const today = todayIso();
  const footer = <Button testID="tontine-new" icon={Plus} label={t("tontine.new")} onPress={() => router.push("/tontine/new")} />;

  if (list.length === 0) {
    return (
      <Screen title={t("tontine.title")} back subtitle={null} speech={t("tontine.empty_text")} footer={footer}>
        <EmptyState icon={HandCoins} title={t("tontine.empty_title")} text={t("tontine.empty_text")} />
      </Screen>
    );
  }
  return (
    <Screen title={t("tontine.title")} back speech={t("tontine.title")} footer={footer}>
      {list.map((tt) => {
        const ms = members.filter((m) => m.tontineId === tt.id);
        const dates = dueDates(tt.startDate, tt.frequency, ms.length);
        const round = currentRound(dates, today);
        const s = roundSummary(round, dates, ms, tt.contributionAmount, paid, today);
        const late = lateContributions(dates, ms, paid, today).length;
        return (
          <Card key={tt.id} testID={`tontine-${tt.name}`} onPress={() => router.push({ pathname: "/tontine/[id]", params: { id: tt.id } })} accessibilityLabel={tt.name}>
            <AppText variant="bodyLg" style={{ fontFamily: "Inter_600SemiBold" }}>{tt.name}</AppText>
            <AppText variant="bodySm" color="textSecondary">
              {t("tontine.card", { amount: formatAmount(tt.contributionAmount), count: ms.length, frequency: t(`tontine.${tt.frequency}`) })}
            </AppText>
            <AppText variant="bodyMd" color="primary" style={{ marginTop: 6 }}>
              {t("tontine.round", { round, total: ms.length })} · {s.beneficiary ? t("tontine.beneficiary", { name: s.beneficiary.name }) : ""}
            </AppText>
            {late > 0 ? <AppText variant="bodySm" color="danger">! {t("tontine.late", { count: late })}</AppText> : null}
          </Card>
        );
      })}
    </Screen>
  );
}

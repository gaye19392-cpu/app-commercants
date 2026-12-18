import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { FileDown, Lightbulb, RefreshCw, ShieldAlert } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppText, Button, Card, ErrorText, ListRow, Notice, ProgressBar, Screen, ScoreRing } from "@/components";
import { api, type TrustScore } from "@/api";
import { DEMO_TRUST_SCORE, trustReportHtml } from "@/domain/trustReport";
import { useTranslation } from "@/i18n";
import { haptic } from "@/lib/feedback";
import { formatDay } from "@/lib/format";
import { kvStorage } from "@/lib/storage";
import { useSession } from "@/store/session";
import { syncNow } from "@/sync/controller";
import { useTheme } from "@/theme";

/** Dernier score calculé, gardé par boutique. */
const cacheKey = (shopId: string) => `trust_score_last:${shopId}`;

function cached(shopId: string): TrustScore | null {
  try {
    const raw = kvStorage.getItem(cacheKey(shopId)) as string | null;
    return raw ? (JSON.parse(raw) as TrustScore) : null;
  } catch {
    return null;
  }
}

/** Module 8 · Score de confiance expliqué, rapport partageable avec accord explicite et révocable. */
export default function TrustScoreScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const shop = useSession((s) => s.shop!);
  const demo = useSession((s) => s.demo);
  const [score, setScore] = useState<TrustScore | null>(() => (demo ? DEMO_TRUST_SCORE : cached(shop.id)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const keep = (s: TrustScore) => {
    setScore(s);
    void kvStorage.setItem(cacheKey(shop.id), JSON.stringify(s));
  };

  const compute = async () => {
    if (demo) return setScore({ ...DEMO_TRUST_SCORE, computed_at: new Date().toISOString() });
    setBusy(true);
    setError(null);
    try {
      await syncNow(); // le serveur calcule sur les données les plus récentes
      keep(await api.computeTrustScore(shop.id));
      haptic.success();
    } catch {
      setError(t("trust.need_internet"));
    } finally {
      setBusy(false);
    }
  };

  const setConsent = async (shared: boolean) => {
    if (!score) return;
    if (demo) return setScore({ ...score, shared_with_consent: shared, verify_url: shared ? "https://exemple/v/demo" : null });
    try {
      keep(await api.setTrustConsent(score.id, shop.id, shared));
    } catch {
      setError(t("trust.need_internet"));
    }
  };

  const sendPdf = async () => {
    if (!score?.shared_with_consent) return;
    const { uri } = await Print.printToFileAsync({ html: trustReportHtml(shop.name, score) });
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
  };

  return (
    <Screen
      title={t("trust.title")}
      back
      subtitle={null}
      speech={score ? t("trust.speech", { score: score.score, level: score.level }) : t("trust.intro")}
      footer={<Button testID="trust-compute" icon={RefreshCw} label={t(score ? "trust.recompute" : "trust.compute")} loading={busy} onPress={() => void compute()} />}
    >
      <Notice tone="accentSoft" color="accentText" icon={ShieldAlert}>{t("trust.disclaimer")}</Notice>
      {!score ? <AppText color="textSecondary">{t("trust.intro")}</AppText> : null}
      <ErrorText>{error}</ErrorText>
      {score ? (
        <>
          <View style={{ alignItems: "center", gap: 6 }}>
            <ScoreRing value={score.score} label={t("trust.speech", { score: score.score, level: score.level })} />
            <AppText variant="h2">{t("trust.level", { level: score.level })}</AppText>
            <AppText variant="caption" color="textSecondary">
              {demo ? t("trust.example") : t("trust.computed", { date: formatDay(score.computed_at.slice(0, 10)) })}
            </AppText>
          </View>
          <AppText variant="h2">{t("trust.how")}</AppText>
          {score.factors.map((f) => (
            <Card key={f.key} testID={`factor-${f.key}`}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <AppText variant="bodyMd" style={{ fontFamily: "Inter_600SemiBold", flex: 1 }}>{f.label}</AppText>
                <AppText variant="bodyMd" color="primary" style={{ fontFamily: "Inter_700Bold" }}>{f.points} / {f.max_points}</AppText>
              </View>
              <View style={{ marginVertical: 8 }}>
                <ProgressBar value={f.points / f.max_points} />
              </View>
              <AppText variant="bodySm" color="textSecondary">{f.detail}</AppText>
              {f.points < f.max_points ? (
                <View style={{ flexDirection: "row", gap: 6, marginTop: 6 }}>
                  <Lightbulb size={16} color={theme.colors.accentText} />
                  <AppText variant="bodySm" color="accentText" style={{ flex: 1 }}>{f.tip}</AppText>
                </View>
              ) : null}
            </Card>
          ))}
          <Card>
            <AppText variant="h2">{t("trust.share_title")}</AppText>
            <ListRow testID="trust-consent" label={t("trust.share_consent")} toggle={{ value: score.shared_with_consent, onChange: (v) => void setConsent(v) }} />
            <AppText variant="bodySm" color="textSecondary" style={{ marginVertical: 8 }}>{t("trust.share_hint")}</AppText>
            {score.shared_with_consent ? (
              <View style={{ gap: 8 }}>
                {score.verify_url ? (
                  <AppText variant="bodySm" selectable>
                    {t("trust.verify_link")} : {score.verify_url}
                  </AppText>
                ) : null}
                <Button testID="trust-pdf" icon={FileDown} label={t("trust.send_pdf")} onPress={() => void sendPdf()} />
                <Button variant="ghost" size="md" label={t("trust.revoke")} onPress={() => void setConsent(false)} />
              </View>
            ) : null}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

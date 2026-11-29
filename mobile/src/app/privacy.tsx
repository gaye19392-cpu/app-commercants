import { router } from "expo-router";
import { ExternalLink, ShieldCheck } from "lucide-react-native";
import { Linking } from "react-native";

import { AppText, Button, Card, Screen } from "@/components";
import { useTranslation } from "@/i18n";
import { privacyUrl } from "@/lib/config";
import { useTheme } from "@/theme";

const POINTS = ["collect", "why", "customers", "sharing", "rights"] as const;

/** Politique de confidentialité en langage simple (lisible aussi à voix haute). */
export default function PrivacyScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const text = [t("privacy.intro"), ...POINTS.map((p) => t(`privacy.${p}`))].join(" ");
  return (
    <Screen
      title={t("privacy.title")}
      subtitle={null}
      back
      speech={text}
      footer={<Button label={t("common.back")} variant="soft" onPress={() => router.back()} />}
    >
      <ShieldCheck size={40} color={theme.colors.primary} />
      <AppText variant="bodyLg">{t("privacy.intro")}</AppText>
      {POINTS.map((p) => (
        <Card key={p}>
          <AppText>{t(`privacy.${p}`)}</AppText>
        </Card>
      ))}
      <Button variant="ghost" size="md" icon={ExternalLink} label={t("privacy.full")} onPress={() => void Linking.openURL(privacyUrl())} />
    </Screen>
  );
}

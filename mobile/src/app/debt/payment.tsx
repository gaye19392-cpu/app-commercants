import { ComingSoon } from "@/components";
import { useTranslation } from "@/i18n";

/** Arrive dans une phase suivante (voir README : Phases 3 à 5). */
export default function Screen() {
  const { t } = useTranslation();
  return <ComingSoon title={t("home.payment_received")} back={true} />;
}

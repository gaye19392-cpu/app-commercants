import { timeAgo } from "@/domain/marketplace";
import { useTranslation } from "@/i18n";

/** « il y a 2 h », « il y a 3 j », sinon la date. */
export function useAgo() {
  const { t } = useTranslation();
  return (iso: string | null) => {
    if (!iso) return "";
    const a = timeAgo(iso);
    return a.unit === "date" ? new Date(iso).toLocaleDateString("fr-SN") : t(`market.ago_${a.unit}`, { count: a.value });
  };
}

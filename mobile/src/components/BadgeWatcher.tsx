/**
 * Surveille depuis les onglets les badges (fêtés une seule fois chacun) et l'objectif du
 * mois (fêté une fois par mois, quand il est atteint), l'un après l'autre.
 */
import { useState } from "react";

import { useBadgeStats } from "@/data/badges";
import { useSalesGoal } from "@/data/salesGoal";
import { evaluateBadges, newlyEarned, type BadgeCode } from "@/domain/badges";
import { useTranslation } from "@/i18n";
import { formatAmount } from "@/lib/format";
import { useLearning } from "@/store/learning";
import { useCan } from "@/store/role";
import { useSession } from "@/store/session";
import { useSettings } from "@/store/settings";

import { BadgeCelebration } from "./Badges";
import { GoalCelebration } from "./Goal";

function Watcher({ shopId, badges, goal }: { shopId: string; badges: boolean; goal: boolean }) {
  const { t } = useTranslation();
  const stats = useBadgeStats(shopId);
  const celebrated = useLearning((s) => s.celebrated);
  const [dismissed, setDismissed] = useState<BadgeCode[]>([]);
  const fresh = badges ? newlyEarned(evaluateBadges(stats), [...celebrated, ...dismissed]) : [];
  const salesGoal = useSalesGoal(shopId);
  const goalCelebrated = useSettings((s) => s.goalCelebrated);
  const goalDone = goal && !!salesGoal.pace?.done && goalCelebrated !== salesGoal.month;
  return (
    <>
      <BadgeCelebration
        codes={fresh}
        onClose={() => {
          setDismissed((d) => [...d, ...fresh]);
          useLearning.getState().markCelebrated(fresh);
        }}
      />
      <GoalCelebration
        visible={goalDone && fresh.length === 0}
        text={t("goal.celebrate_text", { target: formatAmount(salesGoal.pace?.target ?? 0) })}
        onClose={() => useSettings.getState().setGoalCelebrated(salesGoal.month)}
      />
    </>
  );
}

export function BadgeWatcher() {
  const shopId = useSession((s) => s.shop?.id);
  // Les badges récompensent le patron : un employé ne fête pas ceux de la boutique.
  const owner = useSession((s) => (s.shop?.role ?? "owner") === "owner");
  // L'objectif du mois : patron et gérant (ceux qui le voient à l'accueil).
  const seesReports = useCan("reports");
  return shopId && (owner || seesReports) ? <Watcher shopId={shopId} badges={owner} goal={seesReports} /> : null;
}

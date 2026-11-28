/** Surveille les badges depuis les onglets et fête une seule fois chaque nouveau badge. */
import { useState } from "react";

import { useBadgeStats } from "@/data/badges";
import { evaluateBadges, newlyEarned, type BadgeCode } from "@/domain/badges";
import { useLearning } from "@/store/learning";
import { useSession } from "@/store/session";

import { BadgeCelebration } from "./Badges";

function Watcher({ shopId }: { shopId: string }) {
  const stats = useBadgeStats(shopId);
  const celebrated = useLearning((s) => s.celebrated);
  const [dismissed, setDismissed] = useState<BadgeCode[]>([]);
  const fresh = newlyEarned(evaluateBadges(stats), [...celebrated, ...dismissed]);
  return (
    <BadgeCelebration
      codes={fresh}
      onClose={() => {
        setDismissed((d) => [...d, ...fresh]);
        useLearning.getState().markCelebrated(fresh);
      }}
    />
  );
}

export function BadgeWatcher() {
  const shopId = useSession((s) => s.shop?.id);
  return shopId ? <Watcher shopId={shopId} /> : null;
}

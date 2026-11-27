import { FeedingTemplate, LotFeeding, WithId } from "@/interfaces";
import db from "@/services/database";
import { orderBy } from "@/services/query";
import { useEffect, useState } from "react";

/** Boqish shablonlari (standart birinchi) */
export function useFeedingTemplates(): WithId<FeedingTemplate>[] {
  const [templates, setTemplates] = useState<WithId<FeedingTemplate>[]>([]);
  useEffect(() => {
    const unsub = db.feeding_templates.watch(
      (data) => setTemplates(data as WithId<FeedingTemplate>[]),
      orderBy("created_at", "asc"),
    );
    return () => unsub();
  }, []);
  return [...templates].sort((a, b) => Number(!!b.is_default) - Number(!!a.is_default));
}

/** Barcha partiyalarning boqish sozlamalari: lotId → sozlama */
export function useLotFeedingMap(): Map<string, WithId<LotFeeding>> {
  const [rows, setRows] = useState<WithId<LotFeeding>[]>([]);
  useEffect(() => {
    const unsub = db.lot_feeding.watch((data) => setRows(data as WithId<LotFeeding>[]), orderBy("id", "asc"));
    return () => unsub();
  }, []);
  return new Map(rows.map((r) => [r.id, r]));
}

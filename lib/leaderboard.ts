// lib/leaderboard.ts
// Contribution points are computed server-side (Cloud Functions) and stored on
// users/{uid}.points / .stats. Clients can read but never write them.
import { useEffect, useState } from "react";
import {
  collection,
  doc,
  getCountFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { app, db } from "./firebase";

/** Asks the server to recount the signed-in chef's points (Leaderboard open). */
export function refreshMyStats() {
  return httpsCallable(getFunctions(app), "refreshMyStats")({}).catch(() => {});
}

export const POINTS = { recipe: 10, save: 5, lesson: 3 } as const;

export type Stats = { recipes: number; saves: number; lessons: number };

export type LeaderboardEntry = {
  uid: string;
  displayName: string;
  photoURL?: string;
  points: number;
  stats: Stats;
};

const emptyStats: Stats = { recipes: 0, saves: 0, lessons: 0 };

function toEntry(id: string, d: any): LeaderboardEntry {
  return {
    uid: id,
    displayName: d.displayName || "Chef",
    photoURL: d.photoURL || "",
    points: Number(d.points) || 0,
    stats: { ...emptyStats, ...(d.stats || {}) },
  };
}

export function useLeaderboard(size = 50) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    return onSnapshot(
      query(collection(db, "users"), where("points", ">", 0), orderBy("points", "desc"), limit(size)),
      (snap) => {
        setEntries(snap.docs.map((d) => toEntry(d.id, d.data())));
        setLoading(false);
      },
      (err) => {
        console.error("Leaderboard error:", err);
        setLoading(false);
      }
    );
  }, [size]);
  return { entries, loading };
}

export function useMyStanding(uid?: string | null) {
  const [me, setMe] = useState<LeaderboardEntry | null>(null);
  const [rank, setRank] = useState<number | null>(null);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(doc(db, "users", uid), async (snap) => {
      const entry = toEntry(snap.id, snap.data() || {});
      setMe(entry);
      if (entry.points <= 0) return setRank(null);
      try {
        const ahead = await getCountFromServer(
          query(collection(db, "users"), where("points", ">", entry.points))
        );
        setRank(ahead.data().count + 1);
      } catch {
        setRank(null);
      }
    });
  }, [uid]);
  return { me, rank };
}

/** Total cooks with a profile: a quick growth number for the community. */
export function useCookCount() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    getCountFromServer(collection(db, "users"))
      .then((r) => setCount(r.data().count))
      .catch(() => {});
  }, []);
  return count;
}

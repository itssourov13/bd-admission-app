import { useMemo } from "react";
import { useQuery, type QueryState } from "./useQuery";
import { useStoreJobs } from "./useStoreJobs";
import { storeConfigured } from "../services/store/runtime";
import type { StoreJobs, StoreJobsState } from "../services/store/jobs";
import * as store from "../repositories/store";
import { buildOfferViews, type OfferView } from "../features/store/offerModel";

export interface StoreOffers {
  /** Presentation models for every offer (cached catalogue + installed/adopted offers). Null until the first local read finishes. */
  views: OfferView[] | null;
  query: QueryState<unknown>;
  state: StoreJobsState;
  jobs: StoreJobs;
  configured: boolean;
}

/**
 * Cached catalogue and install rows come from SQLite (so the list works offline), and live job state comes from the shared controller.
 * The SQLite read repeats whenever the controller reports changed data (finished install/remove, catalogue sync).
 */
export function useStoreOffers(): StoreOffers {
  const { state, jobs } = useStoreJobs();
  const query = useQuery(async (db) => ({ offers: await store.listOffers(db), installs: await store.listInstalls(db) }), [state.dataRevision]);
  const data = query.data;
  const configured = storeConfigured();
  const views = useMemo(
    () => (data ? buildOfferViews(data.offers, data.installs, { configured, active: state.active, queue: state.queue, outcomes: state.outcomes }) : null),
    [data, configured, state.active, state.queue, state.outcomes]
  );
  return { views, query, state, jobs, configured };
}

import { api } from "@/services/api";

/** Mirrors the backend's DEFAULT_METRIC — the event that means "opened a live stream". */
export const DEFAULT_METRIC = "click_youtube_live";

/**
 * Streamers have no live-click event of their own; the equivalent action is
 * following the link out to their Twitch/Kick/YouTube channel.
 */
export const DEFAULT_STREAMER_METRIC = "streamer_service_click";

export type Granularity = "day" | "week" | "month";
export type Platform = "web" | "ios" | "android";
export type RecapPeriod = "week" | "month" | "year";

export interface OverviewTile {
  metric: string;
  value: number;
  previous: number;
  /** null when the prior window was zero — "nuevo", not "+100%". */
  delta_pct: number | null;
}

export interface Overview {
  from: string;
  to: string;
  previous_from: string;
  previous_to: string;
  tiles: OverviewTile[];
}

export interface TrendPoint {
  bucket: string;
  count: number;
  unique_users: number;
  unique_devices: number;
}

export interface Trend {
  metric: string;
  granularity: Granularity;
  points: TrendPoint[];
}

export interface RankingRow {
  position: number;
  program_id?: number;
  program_name?: string;
  streamer_id?: number;
  streamer_name?: string;
  streamer_logo_url?: string | null;
  channel_id: number | null;
  channel_name: string | null;
  channel_logo_url: string | null;
  channel_background_color: string | null;
  value: number;
  unique_users: number;
  previous_position: number | null;
}

export interface EventName {
  event_name: string;
  total: number;
}

export interface RecapProgram {
  position: number;
  program_id: number;
  program_name: string;
  channel_id: number | null;
  channel_name: string | null;
  channel_logo_url: string | null;
  channel_background_color: string | null;
  plays: number;
}

export interface RecapChannel {
  position: number;
  channel_id: number;
  channel_name: string;
  channel_logo_url: string | null;
  channel_background_color: string | null;
  plays: number;
}

export interface RecapStreamer {
  position: number;
  streamer_id: number;
  streamer_name: string;
  streamer_logo_url: string | null;
  plays: number;
}

export type RecapGridShape = "week" | "month";

export interface RecapGridCell {
  /** The day this cell stands for; null for the calendar's leading padding. */
  date: string | null;
  plays: number;
  /** Whichever channel the cell is mostly made of — it decides the colour. */
  channel_id: number | null;
  channel_name: string | null;
  /** Set instead of the channel on a streamer's grid: twitch, kick, youtube. */
  platform: string | null;
  /** The single busiest cell of the grid. */
  peak: boolean;
}

export interface RecapGridRow {
  /** "Mañana" | "Tarde" | "Noche" on a week, "Semana 1"… on a month. */
  label: string;
  /** Always seven, Monday first. */
  cells: RecapGridCell[];
}

export interface RecapGrid {
  shape: RecapGridShape;
  day_labels: string[];
  rows: RecapGridRow[];
  /** "los miércoles a la mañana", ready to drop into the sentence. */
  peak_label: string | null;
}

/**
 * Three views of the same plays: the ranking placas draw the whole period, the
 * ones that feature a single programme or streamer draw only its own.
 */
export interface RecapGrids {
  /** Every programme of the period, coloured by channel. */
  total: RecapGrid;
  /** Every streamer of the period, coloured by platform. */
  streamers: RecapGrid;
  /** Only the top programme. */
  program: RecapGrid | null;
  /** Only the top streamer. */
  streamer: RecapGrid | null;
}

export interface Recap {
  enough_data: boolean;
  /**
   * How many plays a recap needs. Sent by the API rather than hardcoded here so
   * the "you are at 2 of 3" progress cannot drift from the rule gating it.
   */
  period: { type: RecapPeriod; from: string; to: string; label: string };
  top_programs: RecapProgram[];
  top_channels: RecapChannel[];
  top_streamers: RecapStreamer[];
  grids: RecapGrids;
  totals: {
    plays: number;
    distinct_programs: number;
    distinct_channels: number;
  };
  habits: { favorite_weekday: string | null };
  comparison: { plays_delta_pct_vs_previous: number | null };
}

interface RangeParams {
  from: string;
  to: string;
  platform?: Platform;
}

export async function getOverview(params: RangeParams): Promise<Overview> {
  const { data } = await api.get<Overview>("/analytics/overview", { params });
  return data;
}

export async function getTrends(
  params: RangeParams & { metric?: string; granularity?: Granularity },
): Promise<Trend> {
  const { data } = await api.get<Trend>("/analytics/trends", { params });
  return data;
}

export async function getProgramRanking(
  params: RangeParams & { metric?: string; limit?: number },
): Promise<RankingRow[]> {
  const { data } = await api.get<RankingRow[]>("/analytics/rankings/programs", {
    params,
  });
  return data;
}

export async function getChannelRanking(
  params: RangeParams & { metric?: string; limit?: number },
): Promise<RankingRow[]> {
  const { data } = await api.get<RankingRow[]>("/analytics/rankings/channels", {
    params,
  });
  return data;
}

export async function getStreamerRanking(
  params: RangeParams & { metric?: string; limit?: number },
): Promise<RankingRow[]> {
  const { data } = await api.get<RankingRow[]>(
    "/analytics/rankings/streamers",
    {
      params,
    },
  );
  return data;
}

export async function getProgramTrend(
  programId: number,
  params: RangeParams & { metric?: string; granularity?: Granularity },
): Promise<{ program_id: number; metric: string; points: TrendPoint[] }> {
  const { data } = await api.get(`/analytics/programs/${programId}/trend`, {
    params,
  });
  return data;
}

export async function getEventNames(): Promise<EventName[]> {
  const { data } = await api.get<EventName[]>("/analytics/event-names");
  return data;
}

/** The signed-in user's own recap. The backend scopes it by JWT. */
export async function getMyRecap(params?: {
  period?: RecapPeriod;
  date?: string;
}): Promise<Recap> {
  const { data } = await api.get<Recap>("/analytics/me/recap", { params });
  return data;
}

/** Human labels for the event names the backoffice surfaces most. */
export interface RecapFunnelStep {
  id: "viewed" | "had_data" | "interacted" | "tried_share" | "shared";
  label: string;
  people: number;
}

export interface RecapFunnelBreakdown {
  key: string;
  events: number;
  people: number;
}

export interface RecapFunnel {
  from: string;
  to: string;
  /** Oldest raw event kept; the funnel cannot see further back than this. */
  retained_since: string | null;
  retention_days: number;
  /** Nested: each step is a subset of the one before it. */
  steps: RecapFunnelStep[];
  visits: { signed_in: number; anonymous: number; events: number };
  signed_out: {
    viewed: number;
    signup_clicked: number;
    signup_completed: number;
  };
  push_opened: number;
  period_changes: { events: number; people: number };
  views_by_state: RecapFunnelBreakdown[];
  share_outcomes: RecapFunnelBreakdown[];
  share_targets: RecapFunnelBreakdown[];
  placas: RecapFunnelBreakdown[];
}

export async function getRecapFunnel(params: RangeParams): Promise<RecapFunnel> {
  const { data } = await api.get<RecapFunnel>("/analytics/recap-funnel", {
    params,
  });
  return data;
}

export const METRIC_LABELS: Record<string, string> = {
  click_youtube_live: "Clicks en vivo",
  click_youtube_deferred: "Clicks en diferido",
  program_subscribe: "Suscripciones a programas",
  program_unsubscribe: "Bajas de programas",
  streamer_subscribe: "Suscripciones a streamers",
  streamer_unsubscribe: "Bajas de streamers",
  streamer_service_click: "Clicks a streamers",
  zap_use: "Uso de zapping",
  banner_click: "Clicks en banners",
  $pageview: "Vistas de página",
  home_page_visit: "Visitas al home",
  login_success: "Logins",
  signup_success: "Registros",
  recap_view: "Mi resumen: aperturas",
  recap_period_change: "Mi resumen: cambios de período",
  recap_placa_view: "Mi resumen: placas vistas",
  recap_share: "Mi resumen: compartir",
  recap_push_open: "Mi resumen: aperturas desde el push",
  recap_signed_out_view: "Mi resumen: vistas sin sesión",
  recap_signup_click: "Mi resumen: inicios de registro",
  recap_signup_complete: "Mi resumen: registros completados",
};

export const metricLabel = (metric: string): string =>
  METRIC_LABELS[metric] ?? metric;

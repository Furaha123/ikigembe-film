import { IVideoContent, ReleaseState } from './video-content.interface';

export interface MovieListResponse {
  page: number;
  results: IVideoContent[];
  total_results: number;
  total_pages: number;
}

export type ProductionArrangement = 'producer_produced' | 'ikigembe_produced';
export interface ProductionTerms {
  arrangement: ProductionArrangement | 'custom';
  share_id: number | null;
  producer_percentage: number;
  platform_percentage: number;
  other_parties: { name: string; percentage: number }[];
  effective_from: string | null;
  current_arrangement: ProductionArrangement | 'custom';
}

export interface MovieDetailResponse extends IVideoContent {
  copyright_notice?: string;
  trailer_pre_roll_enabled?: boolean;
  /** Admin-only agreement summary; absent on older API responses. */
  production_terms?: ProductionTerms | null;
  /** The producer's display name (detail responses only). */
  producer?: string;
}

export interface MovieCreditsResponse {
  cast: CastMember[];
}

export interface CastMember {
  id: number;
  name: string;
  character?: string;
  profile_path?: string;
}

export interface SimilarMoviesResponse {
  results: IVideoContent[];
}

export interface ProducerSummary {
  avatar_url?: string | null;
  id: number;
  name: string;
  movie_count: number;
  total_views: number;
}

export interface ProducersListResponse {
  count: number;
  results: ProducerSummary[];
}

export interface ProducerProfile {
  id: number;
  name: string;
  bio?: string | null;
  avatar_url?: string | null;
  cover_url?: string | null;
}

export interface EditableProducerProfile extends ProducerProfile {
  display_name: string;
}

export interface ProducerMoviesResponse {
  producer: ProducerProfile;
  page: number;
  results: IVideoContent[];
  total_results: number;
  total_pages: number;
}

export interface MoviePreview {
  copyright_notice?: string;
  id: number;
  title: string;
  overview: string;
  genre: string;
  genres: string[];
  thumbnail_url: string | null;
  backdrop_url: string | null;
  trailer_url: string | null;
  duration_minutes: number;
  release_date: string;
  release_at?: string | null;
  release_state?: ReleaseState;
  rating: number;
  price: number;
  has_free_preview: boolean;
  producer_name: string;
  studio_name: string;
}

export type HlsStatus = 'not_started' | 'processing' | 'ready' | 'failed';

/** Subtitle track. `url` is a short-lived signed URL, or null when the user isn't entitled. */
export interface SubtitleTrack {
  id: number;
  language_code: string;
  language_name: string;
  url: string | null;
  is_default: boolean;
  ordering: number;
}

export type StreamType = 'hls' | 'mp4';

export interface StreamMovie {
  copyright_notice?: string;
  id: number;
  title: string;
  video_url: string | null;
  trailer_url: string | null;
  subtitles: SubtitleTrack[];
  duration_minutes: number | null;
  access_granted: boolean;
  hls_status: HlsStatus;
  hls_url: string | null;
}

/** GET /api/movies/<id>/stream/ — the only supported way for a viewer to play a film. */
export interface StreamResponse {
  movie: StreamMovie;
  stream_url: string;
  stream_type: StreamType;
  hls_status: HlsStatus;
  /** Null for encrypted films (an MP4 would bypass the encryption). */
  fallback_url: string | null;
  subtitles: SubtitleTrack[];
  /** Pseudonymous session code to draw over the video (PLAYBACK_WATERMARK); null when off. */
  watermark?: string | null;
}

/**
 * What the video player needs to play a film. Holds signed, expiring URLs:
 * keep it in memory only for the lifetime of the player — never persist it.
 */
export interface PlaybackSource {
  copyright_notice?: string;
  src: string;
  type: StreamType;
  fallbackSrc: string | null;
  subtitles: SubtitleTrack[];
  watermark?: string | null;
}

/** POST /api/movies/<id>/progress/ — whole seconds; a view is consumed at >= 90 %. */
export interface WatchProgressPayload {
  progress_seconds: number;
  duration_seconds: number;
  watch_session_id?: string;
  watched_seconds?: number;
  playback_sample?: boolean;
  playback_reason?: PlaybackProgressReason;
  analytics?: import('../../core/services/analytics.service').VisitorContext;
}

export interface WatchProgressResponse extends WatchProgressPayload {
  movie: number;
  completed: boolean;
  last_watched_at: string | null;
}

export type PlaybackProgressReason = 'started' | 'resumed' | 'interval' | 'buffering' | 'pause' | 'ended' | 'close' | 'unload';

/** Emitted by the video player; `unload` means the page is being hidden or closed. */
export interface PlaybackProgress {
  position: number;
  duration: number;
  reason: PlaybackProgressReason;
  watchSession?: { id: string; seconds: number };
}

export type CatalogSort = 'newest' | 'most_watched' | 'title' | 'release_soon';
export type CatalogAvailability = 'released' | 'coming_soon' | 'all';

/** Query of GET /movies/catalog/ — also the URL query params of /films. */
export interface CatalogFilters {
  q?: string;
  genre?: string;
  language?: string;
  year?: number | null;
  availability?: CatalogAvailability;
  sort?: CatalogSort;
  page?: number;
  page_size?: number;
}

export interface CatalogPage {
  count?: number;
  next?: string | null;
  previous?: string | null;
  page: number;
  page_size: number;
  total_results: number;
  total_pages: number;
  sort: CatalogSort;
  results: IVideoContent[];
}

export interface GenresResponse {
  /** Active genres only (admin-managed); `count` = listed films carrying it. */
  results: { name: string; slug?: string; count: number }[];
  languages: { code: string; name: string }[];
}

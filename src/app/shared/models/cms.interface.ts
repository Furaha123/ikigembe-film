// ── CMS pages ───────────────────────────────────────────────────────────

/** GET /api/pages/ item (published pages only). */
export interface CmsPageSummary {
  slug: string;
  title: string;
  updated_at: string;
}

/** GET /api/pages/<slug>/ — `body` is admin-authored HTML; bind with [innerHTML] only. */
export interface CmsPage extends CmsPageSummary {
  body: string;
}

/** Admin read shape (GET/POST/PATCH /api/admin/dashboard/cms/pages/). */
export interface AdminCmsPage extends CmsPage {
  id: number;
  is_published: boolean;
  updated_by: string | null;
  created_at: string;
}

export interface AdminCmsPagePayload {
  slug: string;
  title: string;
  body: string;
  is_published: boolean;
}

// ── Ads ─────────────────────────────────────────────────────────────────

export type AdPlacement = 'home_hero' | 'home_banner' | 'browse_inline' | 'movie_detail' | 'sidebar'
  | 'home_inline' | 'film_catalogue' | 'producer_profile' | 'casting' | 'pre_roll';

export type AdCreativeType = 'image' | 'video';
export type AdStatus = 'draft' | 'scheduled' | 'active' | 'paused' | 'ended';

export interface AdCreativeDetails {
  poster_url?: string | null;
  mobile_creative_url?: string | null;
  advertiser_name?: string;
  creative_type?: AdCreativeType;
  headline?: string;
  description?: string;
  cta_label?: string;
  display_duration?: number;
}

export interface AdCampaignDetails extends AdCreativeDetails {
  placements?: AdPlacement[];
  is_draft?: boolean;
  frequency_limit?: number;
}

export interface AdPerformance {
  campaign_id: number;
  campaign_name: string;
  placement: AdPlacement;
  impressions: number;
  reach: number;
  clicks: number;
  ctr: number;
  video_starts: number;
  video_completes: number;
  completion_rate: number;
}

export const AD_PLACEMENTS: AdPlacement[] = ['home_hero', 'home_banner', 'browse_inline', 'movie_detail', 'sidebar', 'home_inline', 'film_catalogue', 'producer_profile', 'casting', 'pre_roll'];

/** GET /api/ads/?placement= item — live campaigns, highest priority first. */
export interface Ad extends AdCreativeDetails {
  ends_at?: string;
  priority?: number;
  delivery_token?: string;
  id: number;
  name: string;
  creative_url: string | null;
  target_url: string;
  placement: AdPlacement;
}

/** Admin read shape; impressions/clicks/CTR are read-only. */
export interface AdminAd extends Ad, AdCampaignDetails {
  status?: AdStatus;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  priority: number;
  impressions: number;
  clicks: number;
  /** 0–1 */
  click_through_rate: number;
  created_at: string;
  updated_at: string;
}

/** Sent as multipart/form-data. `creative` is required on create, optional on update. */
export interface AdminAdPayload extends AdCampaignDetails {
  name: string;
  creative?: File | null;
  poster?: File | null;
  mobile_creative?: File | null;
  target_url: string;
  placement: AdPlacement;
  starts_at: string;
  ends_at: string;
  is_active: boolean;
  priority: number;
}

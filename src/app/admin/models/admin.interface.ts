import { LifecycleStatus } from '../../shared/utils/film-status';

export interface DashboardFinancials {
  total_revenue: number;
  producer_revenue: number;
  platform_commission: number;
  revenue_today: number;
  revenue_this_month: number;
  total_paid_to_producers: number;
  total_profit: number;
  /** Demo mode: the figures above include simulated payments (no money moved). */
  demo_mode?: boolean;
  /** Completed payments split into real money and simulated (demo) money. */
  by_source?: Record<'real' | 'simulated', { film_sales: number; services: number }>;
  /** All-time provider fees: actual + estimated; unknown fees counted (never zero). */
  provider_fees?: { actual: number; estimated: number; known_total: number; unknown_payments: number };
}

export interface DashboardOverview {
  total_viewers: number;
  total_producers: number;
  total_movies: number;
  total_views: number;
  measured_film_views?: number;
  finance_kpis?: DashboardFinanceKpis;
  pending_submissions: number;
  total_watch_seconds: number;
  web_visitors: number;
  subscriptions_confirmed: number;
  financials: DashboardFinancials;
}

export interface DashboardFinanceKpis {
  filmTotals: { total_revenue: number | null; platform_commission: number | null; producer_share: number | null };
  real: { film_sales: number; services: number } | null;
  simulated: { film_sales: number; services: number };
  filmToday: number | null;
  filmMonth: number | null;
  completedPayouts: { real: number; simulated: number; unclassified: number };
  realPlanPayments: number;
  simulatedPlanPayments: number;
  realProviderFees: { actual: number; estimated: number; known_total: number; unknown_payments: number };
  currentMonth: string;
  trend: Pick<RevenueTrendItem, 'period_start' | 'total_revenue' | 'platform_commission' | 'producer_share'>[];
}

export type AdminUserRole = 'Viewer' | 'Producer' | 'Admin';
export type AdminUserStatus = 'active' | 'pending_approval' | 'suspended';
export type AdminAuthMethod = 'OAuth' | 'Basic';

export interface AdminUserRow {
  id: number;
  name: string;
  date_joined: string;
  role: AdminUserRole;
  status: AdminUserStatus;
  auth_method: AdminAuthMethod;
}

export interface AdminUserFilters {
  search: string;
  role: AdminUserRole | '';
  status: AdminUserStatus | '';
  auth_method: AdminAuthMethod | '';
}

export interface AdminUserPage {
  count: number;
  results: AdminUserRow[];
  can_create_admin: boolean;
}

export interface CreateAdminPayload {
  full_name: string;
  email: string;
  password: string;
  confirm_admin: boolean;
}

export interface ViewerItem {
  id: number;
  name: string;
  payment_count: number;
  total_paid_rwf: number;
  last_payment_date: string | null;
  is_active: boolean;
}

export interface ViewerDetail {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  movies_watched: number;
  total_paid_rwf: number;
  is_active: boolean;
  date_joined: string;
}

export interface ProducerItem {
  id: number;
  name: string;
  email: string;
  phone_number: string | null;
  studio_name?: string | null;
  movies_uploaded: number;
  total_earnings: number;
  balance: number;
  pending_withdrawals: number;
  total_withdrawn: number;
  is_active: boolean;
  date_joined: string;
  /** Server-computed: suspended (account) wins, then whether the one-time setup is finished. */
  status?: ProducerListStatus;
  /** Setup step 1: the producer profile (onboarding) is completed. */
  profile_complete?: boolean;
  /** Setup step 2: an active signed distribution agreement. */
  contract_signed?: boolean;
  suspension_reason?: string | null;
  country?: string | null;
  bio?: string | null;
  years_of_experience?: number | null;
}

export interface FilmSubmissionItem {
  id: number;
  title: string;
  producer_name: string;
  studio_name: string | null;
  submission_date: string;
  genre: string | null;
  duration_minutes: number | null;
  status: 'draft' | 'pending_review' | 'pending_admin_review' | 'approved' | 'rejected' | 'approved_pending_contract' | 'changes_requested';
  /** Server-derived (approval + active flag + release time); see `shared/utils/film-status.ts`. */
  lifecycle_status?: LifecycleStatus;
  is_active?: boolean;
  /** UTC; shown in Kigali time. */
  release_at?: string | null;
  rejection_reason: string | null;
  thumbnail_url: string | null;
  synopsis?: string | null;
  cast?: string | null;
  genres?: string | null;
  hls_status?: HlsStatus | null;
  hls_url?: string | null;
  hls_error_message?: string | null;
  video_url?: string | null;
  trailer_url?: string | null;
  free_preview?: boolean;
  copyright_url?: string | null;
}

/** Result of POST /admin/dashboard/movies/<id>/schedule|publish|unpublish/. */
export interface FilmLifecycleResult {
  id: number;
  lifecycle_status: LifecycleStatus;
  approval_status: FilmSubmissionItem['status'];
  is_active: boolean;
  release_at: string | null;
  detail: string;
}

export type HlsStatus = 'not_started' | 'processing' | 'ready' | 'failed';

export interface FilmHlsStatusResponse {
  id: number;
  hls_status: HlsStatus;
  hls_url: string | null;
  hls_error_message: string | null;
}

export type IdentityDocumentType = 'national_id' | 'passport';

/** GET /admin/dashboard/contracts/<id>/identity-document/ — one audited view of the ID a producer signed with. */
export interface ContractIdentityDocument {
  contract_id: number;
  contract_version: number;
  producer_id: number;
  producer_email: string;
  signed_name: string;
  signed_at: string;
  document_type: IdentityDocumentType;
  format: 'pdf' | 'image';
  /** Short-lived private link (a credential: keep in component memory only). */
  url: string;
  expires_in: number;
}

export interface ProducerContractItem {
  renewal_status?: 'active' | 'expiring-soon' | 'renewal-required' | 'renewed' | 'terminated';
  id: number;
  producer_id: number;
  producer_email: string;
  producer_name: string;
  studio_name: string | null;
  version: number;
  status: 'active' | 'expired' | 'terminated';
  terminated_at?: string | null;
  terminated_by?: number | null;
  termination_reason?: string;
  signed_at: string;
  expires_at: string;
  /** Older contracts only (drawn on screen or an uploaded photo). */
  signature_photo_url: string | null;
  signature_method: 'id_document' | 'drawn' | 'photo';
  /** The ID itself is fetched per view: AdminService.getContractIdentityDocument(). */
  has_identity_document: boolean;
  identity_document_type: IdentityDocumentType | '';
  identity_document_format: 'pdf' | 'image' | null;
  signed_name: string;
  language: 'en' | 'rw' | '';
  terms_version: number | null;
  terms_sha256: string;
  ip_address: string;
  user_agent: string;
  created_at: string;
}

export type ProducerListStatus = 'ready' | 'incomplete' | 'suspended';

/** GET /admin/dashboard/producers/<id>/documents/ — onboarding details and per-film copyright proofs. */
export interface ProducerDocuments {
  /** The ID on the producer's latest contract (no link — fetch it per view), or null. */
  identity_document: {
    contract_id: number;
    contract_version: number;
    contract_status: 'active' | 'expired' | 'terminated';
    signed_name: string;
    signed_at: string;
    document_type: IdentityDocumentType;
    format: 'pdf' | 'image';
  } | null;
  profile: {
    studio_name: string; country: string; bio: string; experience: string; address: string; copyright_code: string;
  };
  copyright_documents: {
    movie_id: number;
    title: string;
    approval_status: string;
    /** Short-lived private link, or null when the film has no document. */
    url: string | null;
  }[];
}

export interface PaymentItem {
  id: number;
  user: string;
  movie_title: string;
  amount: number;
  status: string;
  simulated?: boolean;
  created_at: string;
}

export interface WithdrawalItem {
  id: number;
  producer_name: string;
  producer_email: string;
  amount: number;
  status: string;
  payment_method: string | null;
  bank_name: string | null;
  account_number: string | null;
  account_holder_name: string | null;
  momo_number: string | null;
  momo_provider: string | null;
  created_at: string;
  processed_at: string | null;
}

/** Each list is one page (`?page=`, `?page_size=` ≤ 100, default 50), newest first; `*_total` are full counts. */
export interface TransactionHistory {
  payments: PaymentItem[];
  withdrawals: WithdrawalItem[];
  pending_withdrawals: WithdrawalItem[];
  page?: number;
  page_size?: number;
  payments_total?: number;
  withdrawals_total?: number;
  pending_withdrawals_total?: number;
}

export interface AdminMovie {
  id: number;
  title: string;
  producer: string;
  studio_name?: string | null;
  duration_minutes: number;
  price: number;
  release_date: string;
  submission_date?: string;
  status?: 'pending_admin_review' | 'approved' | 'rejected';
  rejection_reason?: string | null;
  trailer_url: string | null;
  thumbnail_url: string | null;
  is_featured?: boolean;
}

// ── Producer report ───────────────────────────────────
export interface ProducerReportProfile {
  id: number;
  name: string;
  email: string | null;
  phone_number: string | null;
  address: string;
  copyright_code: string;
  total_earnings: number;
  balance: number;
  pending_withdrawals: number;
  total_withdrawn: number;
}

export interface ProducerReportMovie {
  id: number;
  title: string;
  price: number;
  views: number;
  release_date: string;
  total_revenue: number;
  purchase_count: number;
  producer_share: number;
}

export interface ProducerReport {
  producer: ProducerReportProfile;
  movies: ProducerReportMovie[];
}

export interface MoviePurchaseItem {
  payment_id: number;
  buyer_name: string;
  phone_number: string | null;
  amount: number;
  status: string;
  deposit_id: string | null;
  purchased_at: string;
}

export interface MoviePurchaseList {
  page: number;
  total_results: number;
  total_pages: number;
  results: MoviePurchaseItem[];
}

export interface ResetPasswordResponse {
  temporary_password: string;
  user_id: number;
  message: string;
}

// ── Paying users report ───────────────────────────────
export interface PayingUserPaymentItem {
  id: number;
  movie_title: string;
  amount: number;
  status: string;
  paid_at: string;
}

export interface PayingUserItem {
  id: number;
  name: string;
  email: string | null;
  phone_number: string | null;
  payment_count: number;
  total_paid_rwf: number;
  first_payment_date: string | null;
  last_payment_date: string | null;
  payments: PayingUserPaymentItem[];
}

export interface PayingUsersReport {
  page: number;
  total_pages: number;
  total_paying_users: number;
  results: PayingUserItem[];
}

// ── Report interfaces ──────────────────────────────────
export interface RevenueTrendSummary {
  total_revenue: number;
  producer_share: number;
  platform_commission: number;
  other_partner_share?: number;
  purchase_count: number;
}

export interface RevenueTrendReport {
  trend: RevenueTrendItem[];
  summary?: RevenueTrendSummary;
}

export interface RevenueTrendItem {
  period_date?: string;
  other_partner_share?: number;
  period_start: string;
  total_revenue: number;
  failed_attempts: number;
  producer_share: number;
  platform_commission: number;
  purchase_count: number;
}

export interface TopMovieItem {
  id: number;
  title: string;
  producer: string;
  views: number;
  unique_viewers: number;
  avg_watch_time_minutes: number;
  completion_rate: number;
  purchase_count: number;
  total_revenue: number;
  producer_share: number;
  platform_commission: number;
  revenue_per_view: number;
}

export interface UserGrowthItem {
  month: string;
  viewers: number;
  producers: number;
  total: number;
  active_users: number;
  paying_users: number;
}

export interface WithdrawalSummaryItem {
  approved?: number;
  processing?: number;
  failed?: number;
  month: string;
  completed: number;
  rejected: number;
  pending: number;
  request_count: number;
}

// ── Per-film revenue splits (append-only) ──────────────────────────────

export interface RevenueParty {
  name: string;
  /** Whole percent, 1–100. */
  percentage: number;
}

export interface FilmRevenueShare {
  id: number;
  contract_id: number;
  contract_version: number;
  producer_percentage: number;
  platform_percentage: number;
  other_parties: RevenueParty[];
  effective_from: string;
  notes: string;
  created_by: string | null;
  created_at: string;
}

/** GET /admin/dashboard/movies/<id>/revenue-shares/ — shares oldest first. */
export interface FilmRevenueShareList {
  movie_id: number;
  /** Split used for payments before the first share (70 today). */
  default_producer_percentage: number;
  current: FilmRevenueShare | null;
  shares: FilmRevenueShare[];
}

/** POST body. Percentages (producer + platform + other parties) must total 100. */
export interface FilmRevenueSharePayload {
  producer_percentage: number;
  platform_percentage: number;
  other_parties?: RevenueParty[];
  /** ISO datetime; defaults to now on the server. */
  effective_from?: string;
  contract_id?: number;
  notes?: string;
}

import { Observable } from 'rxjs';

/** Paginated list shape used by the marketplace endpoints. */
export interface Paginated<T> {
  page: number;
  results: T[];
  total_results: number;
  total_pages: number;
}

/** 202 from every marketplace purchase endpoint; poll /payments/<deposit_id>/status/ afterwards. */
export interface ServicePurchaseAccepted {
  deposit_id: string;
  status: 'Pending';
  message: string;
  amount: number;
  currency: string;
  /** Backend PAYMENT_DEMO_MODE: no gateway was called and no money moves. */
  demo?: boolean;
  /** Hosted payment page (DPO, or the demo checkout). */
  payment_url?: string;
  casting_call_id?: number;
  membership_id?: number;
}

export interface PhonePayload {
  /** Omitted when the gateway collects payment details itself (DPO). */
  phone_number?: string;
}

/**
 * A non-movie purchase handed to PaymentModalComponent: labels plus the call
 * that starts the MoMo deposit. Polling is shared with movie purchases.
 */
export interface ServicePurchase {
  titleKey: string;
  descriptionKey?: string;
  quote: () => Observable<ServiceQuote>;
  /** Set to let an unconfirmed payment be resumed after a reload (see PaymentService.rememberPending). */
  pendingKey?: string;
  /** In-app page to come back to after a hosted-page payment (DPO). */
  returnTo?: string;
  /** phoneNumber is null when the gateway collects payment details itself (DPO). */
  initiate: (phoneNumber: string | null) => Observable<ServicePurchaseAccepted>;
}

export interface ServiceQuote {
  amount: number;
  currency: string;
  /** Plan length (365 for the yearly plans); null for a one-off fee. */
  access_days: number | null;
  /** Casting fee only: true while the producer's Full plan covers casting calls. */
  included?: boolean;
}

// ── Yearly memberships ──────────────────────────────────────────────────

/** Actor membership, or one of the two producer plans (Full: directory + free casting calls; View: directory). */
export type MarketplacePlan = 'actor' | 'producer_full' | 'producer_view';
export type ProducerPlan = Exclude<MarketplacePlan, 'actor'>;

/** GET /marketplace/membership/ — what the signed-in account's yearly plans give it right now. */
export interface MembershipStatus {
  actor: { active: boolean; expires_at: string | null };
  producer: {
    /** Best active producer plan (Full first), null without one. */
    plan: ProducerPlan | null;
    /** End of that plan, renewals included. */
    expires_at: string | null;
    can_view_directory: boolean;
    casting_included: boolean;
    /** An old directory pass still running (bought before the yearly plans). */
    legacy_search_until: string | null;
  };
}

// ── Actor (Viewer with an actor profile) ────────────────────────────────

export type ActorGender = 'female' | 'male' | 'other';

export interface ActorProfile {
  avatar_url?: string | null;
  photo_url?: string | null;
  stage_name: string;
  bio: string;
  gender: ActorGender | '';
  location: string;
  /** Rwanda province name (optional — backend may not yet persist separately). */
  province?: string;
  /** Rwanda district name (optional — backend may not yet persist separately). */
  district?: string;
  languages: string[];
  skills: string[];
  contact_email: string;
  contact_phone: string;
  is_listed: boolean;
  /** YYYY-MM-DD; producers filter the directory by age. */
  date_of_birth: string;
  created_at: string;
  updated_at: string;
}

export type ActorProfilePayload = Omit<ActorProfile, 'created_at' | 'updated_at' | 'photo_url' | 'contact_email' | 'contact_phone' | 'is_listed'> &
  Partial<Pick<ActorProfile, 'contact_email' | 'contact_phone' | 'is_listed'>> & { remove_photo?: boolean };

/**
 * Server lifecycle (apps/marketplace/media.py): pending_upload → processing → approved (live) once the upload
 * checks pass — no admin approval; a failed check is upload_failed (re-upload on the same paid slot, free);
 * replaced = superseded by a live replacement; removed = deleted by the actor or taken down by an admin.
 * pending_review / rejected only appear on rows from the old review flow.
 */
export type ActorVideoStatus =
  | 'pending_upload' | 'processing' | 'upload_failed' | 'pending_review' | 'approved' | 'rejected' | 'replaced' | 'removed';

export type ServicePaymentStatus = 'Pending' | 'Completed' | 'Failed';

export interface ActorVideo {
  id: number;
  actor_id: number;
  title: string;
  description: string;
  status: ActorVideoStatus;
  reject_reason: string | null;
  /** Why the server's upload check failed (upload_failed); the actor can upload again for free. */
  failure_reason?: string;
  /** Videos bought one by one before the yearly membership; null for membership videos. */
  payment_status: ServicePaymentStatus | null;
  amount: number | null;
  /** Signed, expiring URL — never persist it. */
  video_url: string | null;
  /** Signed, expiring poster frame — never persist it. */
  thumbnail_url?: string | null;
  /** Measured by the server after upload. */
  size_bytes?: number | null;
  duration_seconds?: number | null;
  /** The approved video this paid slot replaces once approved. */
  replaces_id?: number | null;
  /** Admin moderation queue only: stage name, else account name ('' when neither is set). */
  actor_name?: string;
  /** Admin moderation queue only. */
  actor_email?: string | null;
  /** The slot accepts an upload now (first upload, or a retry); needs an active membership. */
  can_upload?: boolean;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

/** A new talent video slot (members only; no per-video fee). */
export interface ActorVideoCreatePayload {
  submission_key?: string;
  consent?: boolean;
  title?: string;
  description?: string;
  /** Live video to replace (it stays live until the new one passes the upload checks). */
  replaces?: number;
}

// ── Casting ─────────────────────────────────────────────────────────────

/** draft → (paid) published → closed at the deadline; removed by moderation. pending_review / rejected are legacy. */
export type CastingCallStatus = 'draft' | 'pending_review' | 'published' | 'rejected' | 'closed' | 'removed';
export type CastingAvailabilityFilter = 'all' | 'open' | 'expired';

export interface CastingCall {
  reference?: string;
  applicant_count?: number;
  id: number;
  producer_id: number;
  producer_name: string;
  studio_name: string | null;
  title: string;
  description: string;
  roles: string[];
  deadline_at: string;
  status: CastingCallStatus;
  is_open?: boolean;
  published_at: string | null;
  payment_status: ServicePaymentStatus | null;
  /** Reason given with the last rejection (rejected calls). */
  review_note?: string;
  removal_reason?: string | null;
  reviewed_at?: string | null;
  closed_at?: string | null;
  /** Set once a published call's deadline has been extended (allowed once). */
  deadline_extended_at?: string | null;
  created_at: string;
  updated_at: string;
  // Extended fields — stored by the backend when provided; absent on older records.
  poster_url?: string | null;
  project_type?: string;
  genre?: string;
  shooting_location?: string;
  project_start_date?: string | null;
  project_end_date?: string | null;
  min_age?: number | null;
  max_age?: number | null;
  gender_preference?: ActorGender | '';
  num_actors?: number | null;
  // Physical requirements
  height_min?: number | null;
  height_max?: number | null;
  body_type?: string;
  complexion?: string;
  appearance_notes?: string;
  // Skills & languages
  required_skills?: string[];
  required_languages?: string[];
  // Availability
  availability_notes?: string;
}

export interface CastingCallPayload {
  title: string;
  description: string;
  roles: string[];
  /** Future ISO datetime. */
  deadline_at: string;
  project_type?: string;
  genre?: string;
  shooting_location?: string;
  project_start_date?: string | null;
  project_end_date?: string | null;
  min_age?: number | null;
  max_age?: number | null;
  gender_preference?: ActorGender | '';
  num_actors?: number | null;
  height_min?: number | null;
  height_max?: number | null;
  body_type?: string;
  complexion?: string;
  appearance_notes?: string;
  required_skills?: string[];
  required_languages?: string[];
  availability_notes?: string;
}

/** Search/filter params for the public casting-calls list. */
export interface CastingCallFilters {
  producer?: number;
  search?: string;
  gender?: ActorGender;
  location?: string;
  page?: number;
}

export interface CastingProducer {
  id: number;
  name: string;
  studio: string;
}

export interface CastingCallPage extends Paginated<CastingCall> {
  producers?: CastingProducer[];
}

export interface DirectoryVideo {
  id: number;
  title: string;
  description: string;
  /** Signed, expiring URL — never persist it. */
  video_url: string | null;
  thumbnail_url?: string | null;
  duration_seconds?: number | null;
  created_at: string;
}

export type ApplicationStatus = 'submitted' | 'shortlisted' | 'declined';

export interface CastingApplication {
  id: number;
  casting_call_id: number;
  casting_call_title: string;
  casting_call_reference?: string;
  actor_id: number;
  stage_name: string | null;
  /** Actor profile contact details, when shared with the casting owner. */
  contact_email?: string | null;
  contact_phone?: string | null;
  location?: string | null;
  district?: string | null;
  province?: string | null;
  note: string;
  videos: DirectoryVideo[];
  status: ApplicationStatus;
  created_at: string;
  updated_at: string;
}

export interface ApplyPayload {
  note?: string;
  /** The actor's own approved videos. */
  video_ids: number[];
}

// ── Producer actor directory ────────────────────────────────────────────

export interface DirectoryActor {
  id: number;
  /** Signed thumbnail from an approved talent video, when available. */
  thumbnail_url?: string | null;
  stage_name: string;
  bio: string;
  gender: ActorGender | '';
  age: number | null;
  location: string;
  province?: string;
  district?: string;
  languages: string[];
  skills: string[];
  contact_email: string;
  contact_phone: string;
}

export interface DirectoryActorDetail extends DirectoryActor {
  photo_url?: string | null;
  avatar_url?: string | null;
  videos: DirectoryVideo[];
}

export interface DirectoryFilters {
  q?: string;
  gender?: ActorGender | '';
  min_age?: number | null;
  max_age?: number | null;
  location?: string;
  skill?: string;
  language?: string;
  page?: number;
}

export interface AdminActionResponse {
  detail: string;
}

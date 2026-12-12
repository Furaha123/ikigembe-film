export interface GoogleAuthPayload {
  id_token: string;
  analytics_visitor?: string;
}

export interface RegisterPayload {
  email: string;
  password: string;
  password_confirm: string;
  first_name: string;
  last_name: string;
  role?: string;
  phone_number?: string;
  studio_name?: string;
  analytics_visitor?: string;
}

/** The backend's `account_status`; only `active` accounts may use the actor and producer features. */
export type { AccountStatus } from '../access/marketplace-access';

export interface RegisterErrors {
  email?: string[];
  password?: string[];
  password_confirm?: string[];
  first_name?: string[];
  last_name?: string[];
  phone_number?: string[];
  studio_name?: string[];
  full_name?: string[];
  non_field_errors?: string[];
}

export interface RegisterResponse {
  email: string;
  first_name: string;
  last_name: string;
}

export interface LoginUser {
  permissions?: string[];
  groups?: string[];
  id?: number;
  email?: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
  avatar_url?: string | null;
  is_staff?: boolean;
  role?: string;
  date_joined?: string;
  onboarding_completed?: boolean;
  account_status?: string;
  /** True while the account's email address is unverified: the API answers 403 `email_unverified` almost everywhere. */
  email_verification_required?: boolean;
  /** Producers only (null otherwise). */
  producer_setup?: ProducerSetup | null;
}

/** A producer's one-time setup (the API's `producer_setup`); there is no admin approval. */
export interface ProducerSetup {
  profile_complete: boolean;
  contract_signed: boolean;
  ready: boolean;
}

/** Covers DRF token, JWT, and AWS Cognito response shapes */
export interface LoginResponse {
  // DRF / simple-jwt
  token?: string;
  access?: string;
  refresh?: string;
  key?: string;
  // Cognito flat
  AccessToken?: string;
  access_token?: string;
  refresh_token?: string;
  // Cognito nested
  AuthenticationResult?: {
    AccessToken?: string;
    IdToken?: string;
    RefreshToken?: string;
  };
  // Nested user object
  user?: LoginUser;
  // Flat user info fallback
  first_name?: string;
  last_name?: string;
  email?: string;
  account_status?: string;
}

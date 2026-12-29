import { ToastService } from '../../../../shared/services/toast.service';
import {
  Component, ElementRef, HostListener, OnDestroy, OnInit, PLATFORM_ID,
  computed, inject, signal, viewChild,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { CastingService } from '../../../services/casting.service';
import { AuthService, UserProfile } from '../../../../core/services/auth.service';
import { HasUnsavedChanges } from '../../../../core/guards/unsaved-changes.guard';
import { PaymentModalComponent } from '../../../../shared/components/payment-modal/payment-modal.component';
import { WizardStepsComponent } from '../../../../shared/components/wizard-steps/wizard-steps.component';
import { ProducerIdentityComponent } from '../../../../shared/components/producer-identity/producer-identity.component';
import { DraftStoreService } from '../../../../shared/services/draft-store.service';
import { CastingCall, CastingCallPayload, ServicePurchase, ServiceQuote } from '../../../../shared/models/marketplace.interface';
import { marketplaceErrorMessage } from '../../../../shared/utils/marketplace-error';
import { kigaliInputToIso, kigaliInputValue } from '../../../../shared/utils/film-status';
import { firstFieldError } from '../../../../shared/utils/api-error';
import { castingIsOpen, castingPublicationClass, castingPublicationState } from '../../../../shared/utils/marketplace-status';

export type CastingWizardStep = 'details' | 'review' | 'result';
const STEPS: readonly CastingWizardStep[] = ['details', 'review'];
const POSTER_ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const POSTER_MAX_BYTES = 5 * 1024 * 1024;

export interface CastingWizardDraft {
  step: string;
  kigali?: boolean;
  deadline_at: string;
  // Read older local drafts without discarding their project information.
  title?: string;
  description?: string;
  roles?: string[];
  [key: string]: unknown;
}

export const toLocalInput = kigaliInputValue;

export function futureDate(control: AbstractControl<string>): ValidationErrors | null {
  if (!control.value) return null;
  const t = Date.parse(kigaliInputToIso(control.value) ?? '');
  return Number.isFinite(t) && t > Date.now() ? null : { past: true };
}

/** A published call's deadline only moves later (`datetime-local` strings compare in time order). */
export function notEarlierThan(original: string) {
  return (control: AbstractControl<string>): ValidationErrors | null =>
    control.value && control.value < original ? { earlier: true } : null;
}

@Component({
  selector: 'app-casting-wizard',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink, TranslatePipe, PaymentModalComponent, WizardStepsComponent, ProducerIdentityComponent],
  templateUrl: './casting-wizard.component.html',
  styleUrls: ['../../../../shared/styles/marketplace-page.scss', './casting-wizard.component.scss'],
})
export class CastingWizardComponent implements OnInit, OnDestroy, HasUnsavedChanges {
  private readonly toast = inject(ToastService);
  private readonly fb = inject(FormBuilder);
  private readonly casting = inject(CastingService);
  private readonly auth = inject(AuthService);
  private readonly drafts = inject(DraftStoreService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly stepHeading = viewChild<ElementRef<HTMLElement>>('stepHeading');
  private readonly posterInput = viewChild<ElementRef<HTMLInputElement>>('posterInput');

  readonly stepLabels = [
    'marketplace.postCasting.simpleDetails',
    'marketplace.postCasting.stepReviewPublish',
  ];
  readonly publicationClass = castingPublicationClass;

  step = signal<CastingWizardStep>('details');
  callId = signal<number | null>(null);
  call = signal<CastingCall | null>(null);
  loading = signal(false);
  loadError = signal<string | null>(null);
  saving = signal(false);
  saveError = signal<string | null>(null);
  me = signal<UserProfile | null>(null);
  quote = signal<ServiceQuote | null>(null);
  quoteError = signal<string | null>(null);
  purchase = signal<ServicePurchase | null>(null);
  checking = signal(false);
  readonly minDeadline = toLocalInput(new Date().toISOString());

  // ── Poster state ────────────────────────────────────────────────────────
  /** URL shown in the preview img — either a server URL or a local object URL. */
  posterPreview = signal<string | null>(null);
  posterDragOver = signal(false);
  posterUploading = signal(false);
  posterError = signal<string | null>(null);
  /** Object URL created for local preview; must be revoked when done. */
  private posterObjectUrl: string | null = null;
  private pendingPoster: File | null = null;
  private legacyDraft: Pick<CastingCallPayload, 'title' | 'description'> | null = null;

  details = this.fb.nonNullable.group({
    deadline_at: ['', [Validators.required, futureDate]],
  });

  readonly stepIndex = computed(() => STEPS.indexOf(this.step()));
  readonly state = computed(() => {
    const c = this.call();
    return c ? castingPublicationState(c) : null;
  });
  /**
   * Correcting a published, still-open call: changes go live on save with no fee. The server lets its
   * deadline move later once (`deadline_extended_at`); after that the deadline field is locked.
   */
  readonly editingLive = computed(() => {
    const c = this.call();
    return !!c && c.status === 'published' && castingIsOpen(c);
  });
  readonly deadlineExtended = computed(() => !!this.call()?.deadline_extended_at);
  /** The deadline as loaded, so an unchanged one isn't sent (and doesn't use up the extension). */
  originalDeadline = '';

  private get draftKey(): string {
    return `casting:${this.callId() ?? 'new'}`;
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (id) {
      this.callId.set(id);
      this.loadCall(id);
    } else {
      this.restoreDraft();
    }
    this.auth.getMe().subscribe({ next: me => this.me.set(me), error: () => { /* contact defaults stay empty */ } });
  }

  ngOnDestroy(): void {
    this.revokePosterObjectUrl();
  }

  private loadCall(id: number): void {
    this.loading.set(true);
    this.casting.getCall(id).subscribe({
      next: (c) => {
        this.loading.set(false);
        this.call.set(c);
        // Drafts, rejected calls and open published calls are edited; everything else shows its status.
        if (c.status !== 'draft' && c.status !== 'rejected' && !this.editingLive()) {
          this.step.set('result');
          return;
        }
        this.originalDeadline = toLocalInput(c.deadline_at);
        this.details.patchValue({ deadline_at: toLocalInput(c.deadline_at) });
        if (c.poster_url) this.posterPreview.set(c.poster_url);
        this.restoreDraft();
        if (this.editingLive()) this.applyLiveDeadlineRules();
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        this.loadError.set(err.status === 404 ? 'marketplace.casting.notFound' : (marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed'));
      },
    });
  }

  // ── Steps ──────────────────────────────────────────────────────────────

  next(): void {
    if (this.saving() || this.posterUploading() || this.step() !== 'details') return;
    this.details.controls.deadline_at.updateValueAndValidity();
    this.details.markAllAsTouched();
    if (this.details.invalid) { this.focusFirstInvalid(); return; }
    if (!this.posterPreview()) {
      this.posterError.set('marketplace.postCasting.posterRequired');
      this.posterInput()?.nativeElement.focus();
      return;
    }
    if (this.editingLive()) { this.goTo('review'); return; }
    this.saveDraft(() => {
      const review = () => {
        this.goTo('review');
        if (!this.editingLive()) this.loadQuote();
      };
      if (this.pendingPoster) this.uploadPoster(this.pendingPoster, review);
      else review();
    });
  }

  back(): void {
    const i = STEPS.indexOf(this.step());
    if (i > 0 && this.step() !== 'result') this.goTo(STEPS[i - 1]);
  }

  editSection(step: CastingWizardStep): void {
    this.goTo(step);
  }

  // ── Poster ─────────────────────────────────────────────────────────────

  onPosterFile(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    (event.target as HTMLInputElement).value = '';

    this.selectPoster(file);
  }

  onPosterDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.saving() && !this.posterUploading()) this.posterDragOver.set(true);
  }

  onPosterDrop(event: DragEvent): void {
    event.preventDefault();
    this.posterDragOver.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) this.selectPoster(file);
  }

  private selectPoster(file: File): void {
    if (this.saving() || this.posterUploading()) return;
    if (!POSTER_ALLOWED_TYPES.has(file.type)) {
      this.posterError.set('marketplace.postCasting.posterBadType');
      return;
    }
    if (file.size > POSTER_MAX_BYTES) {
      this.posterError.set('marketplace.postCasting.posterTooLarge');
      return;
    }
    this.posterError.set(null);

    // Show local preview immediately.
    if (isPlatformBrowser(this.platformId)) {
      this.revokePosterObjectUrl();
      this.posterObjectUrl = URL.createObjectURL(file);
      this.posterPreview.set(this.posterObjectUrl);
    }

    this.pendingPoster = file;
    // Queue replacements until the producer confirms the form.
  }

  private uploadPoster(file: File, onUploaded?: () => void): void {
    const id = this.callId()!;
    this.posterUploading.set(true);
    this.casting.uploadPoster(id, file).subscribe({
      next: (c) => {
        this.posterUploading.set(false);
        this.call.set(c);
        this.revokePosterObjectUrl();
        this.posterPreview.set(c.poster_url ?? null);
        this.pendingPoster = null;
        onUploaded?.();
      },
      error: (err: HttpErrorResponse) => {
        this.posterUploading.set(false);
        this.posterError.set(marketplaceErrorMessage(err) ?? 'marketplace.postCasting.posterUploadFailed');
      },
    });
  }

  private revokePosterObjectUrl(): void {
    if (this.posterObjectUrl && isPlatformBrowser(this.platformId)) {
      URL.revokeObjectURL(this.posterObjectUrl);
      this.posterObjectUrl = null;
    }
  }

  // ── Save / pay ─────────────────────────────────────────────────────────

  saveDraft(onSaved?: (call: CastingCall) => void): void {
    if (this.saving() || this.posterUploading()) return;
    if (this.details.invalid) {
      this.details.markAllAsTouched();
      this.saveError.set('marketplace.postCasting.fixErrors');
      return;
    }
    const payload = this.payload();
    const id = this.callId();
    const creating = id === null;
    if (creating && !this.pendingPoster) {
      this.posterError.set('marketplace.postCasting.posterRequired');
      return;
    }
    const form = new FormData();
    if (creating && this.pendingPoster) {
      form.append('poster', this.pendingPoster);
      form.append('deadline_at', payload.deadline_at!);
      if (this.legacyDraft?.title) form.append('title', this.legacyDraft.title);
      if (this.legacyDraft?.description) form.append('description', this.legacyDraft.description);
    }
    const req: Observable<CastingCall> = creating ? this.casting.createCall(form) : this.casting.updateCall(id, payload);
    this.saving.set(true);
    this.saveError.set(null);
    req.subscribe({
      next: (call) => {
        this.saving.set(false);
        this.drafts.clear(this.draftKey);
        this.callId.set(call.id);
        this.call.set(call);
        if (creating) {
          this.pendingPoster = null;
          this.revokePosterObjectUrl();
          this.posterPreview.set(call.poster_url ?? null);
        }
        this.details.markAsPristine();
        this.drafts.clear('casting:new');
        if (onSaved) onSaved(call);
        else this.toast.success('marketplace.postCasting.draftSaved');
      },
      error: (err: HttpErrorResponse) => {
        this.saving.set(false);
        if (err.status === 409) {
          this.saveError.set('marketplace.postCasting.notDraft');
          return;
        }
        this.saveError.set(marketplaceErrorMessage(err) ?? firstFieldError(err) ?? 'marketplace.errors.saveFailed');
      },
    });
  }

  /** Saves edits to a published call; they are live at once. */
  saveLiveChanges(): void {
    this.saveDraft((call) => {
      this.originalDeadline = toLocalInput(call.deadline_at);
      const finish = () => { this.goTo('result'); this.toast.success('marketplace.postCasting.changesLive'); };
      if (this.pendingPoster) this.uploadPoster(this.pendingPoster, finish);
      else finish();
    });
  }

  /** The fee is already paid (deadline moved, or a legacy rejected call): publishing needs no new payment. */
  readonly alreadyPaid = computed(() => this.call()?.payment_status === 'Completed');
  /** The producer's Full plan covers casting calls: publishing needs no payment. */
  readonly includedInPlan = computed(() => !!this.quote()?.included);

  payAndPublish(): void {
    if (this.purchase() || this.saving()) return;
    const deadline = this.details.controls.deadline_at;
    deadline.updateValueAndValidity();
    if (deadline.invalid) {
      this.saveError.set('marketplace.producerCasting.deadlineFuture');
      return;
    }
    if (this.alreadyPaid()) {
      this.saveDraft((call) => this.publishPaid(call.id));
      return;
    }
    if (this.includedInPlan()) {
      this.saveDraft((call) => this.publishWith(this.casting.publishWithPlan(call.id)));
      return;
    }
    this.saveDraft((call) => {
      this.purchase.set({
        titleKey: 'marketplace.producerCasting.publishTitle',
        descriptionKey: 'marketplace.producerCasting.publishDesc',
        quote: () => this.casting.getQuote('casting_announcement'),
        pendingKey: `service:casting:${call.id}`,
        returnTo: `/producer/casting/${call.id}/edit`,
        initiate: (phone) => this.casting.purchaseCall(call.id, phone),
      });
    });
  }

  onPaid(): void {
    this.purchase.set(null);
    this.goTo('result');
    this.refreshState();
  }

  private publishPaid(id: number): void {
    this.publishWith(this.casting.submitCall(id));
  }

  private publishWith(request: Observable<CastingCall>): void {
    this.saving.set(true);
    this.saveError.set(null);
    request.subscribe({
      next: (c) => {
        this.saving.set(false);
        this.call.set(c);
        this.goTo('result');
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.saveError.set(marketplaceErrorMessage(err) ?? 'marketplace.errors.saveFailed');
      },
    });
  }

  closePurchase(): void {
    this.purchase.set(null);
    this.refreshState();
  }

  refreshState(): void {
    const id = this.callId();
    if (!id) return;
    this.checking.set(true);
    this.casting.getCall(id).subscribe({
      next: (c) => { this.checking.set(false); this.call.set(c); },
      error: () => this.checking.set(false),
    });
  }

  loadQuote(): void {
    if (this.quote()) return;
    this.quoteError.set(null);
    this.casting.getQuote('casting_announcement').subscribe({
      next: (q) => this.quote.set(q),
      error: (err: HttpErrorResponse) => this.quoteError.set(
        err.status === 503 ? 'marketplace.purchase.unavailable' : (marketplaceErrorMessage(err) ?? 'marketplace.purchase.quoteFailed'),
      ),
    });
  }

  // ── Draft & leaving ────────────────────────────────────────────────────

  persist(): void {
    if (this.step() === 'result') return;
    this.drafts.save<CastingWizardDraft>(this.draftKey, { ...this.legacyDraft, step: this.step(), kigali: true, ...this.details.getRawValue() });
  }

  hasUnsavedChanges(): boolean {
    if (this.step() === 'result' || this.saving() || this.purchase()) return false;
    return !!this.pendingPoster || this.details.dirty;
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(e: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) e.preventDefault();
  }

  private restoreDraft(): void {
    const d = this.drafts.load<CastingWizardDraft>(this.draftKey);
    if (!d) return;
    const legacy = d.roles || d.title;
    const extra = legacy ? [d.title, ...(d.roles ?? []), d['project_type'], d['genre'], d['shooting_location'],
      d['project_start_date'], d['project_end_date'], d['availability_notes'], d['appearance_notes'],
      d['required_skills'], d['required_languages']].filter(v => typeof v === 'string' && v.trim()) : [];
    if (!this.callId()) {
      const title = typeof d.title === 'string' ? d.title : '';
      const description = [typeof d.description === 'string' ? d.description : '', ...extra].filter(Boolean).join('\n\n');
      this.legacyDraft = { title: title.slice(0, 255), description };
    }
    this.details.patchValue({
      deadline_at: typeof d.deadline_at === 'string' && d.deadline_at
        ? d.kigali ? d.deadline_at : toLocalInput(new Date(d.deadline_at))
        : '',
    });
    // A local draft cannot retain a selected File; return to the form to reselect the poster.
    this.step.set('details');
    this.details.markAsDirty();
  }

  private applyLiveDeadlineRules(): void {
    const deadline = this.details.controls.deadline_at;
    if (this.deadlineExtended()) {
      deadline.setValue(this.originalDeadline);
      deadline.disable();
    } else {
      deadline.addValidators(notEarlierThan(this.originalDeadline));
      deadline.updateValueAndValidity();
    }
  }

  private payload(): Partial<CastingCallPayload> {
    const v = this.details.getRawValue();
    const base: Partial<CastingCallPayload> = {};
    if (!this.editingLive() || v.deadline_at !== this.originalDeadline) {
      base.deadline_at = kigaliInputToIso(v.deadline_at) ?? undefined;
    }
    return base;
  }

  private goTo(step: CastingWizardStep): void {
    this.step.set(step);
    this.saveError.set(null);
    this.persist();
    if (!isPlatformBrowser(this.platformId)) return;
    setTimeout(() => this.stepHeading()?.nativeElement.focus());
  }

  private focusFirstInvalid(): void {
    if (!isPlatformBrowser(this.platformId)) return;
    setTimeout(() => document.querySelector<HTMLElement>('app-casting-wizard .ng-invalid.ng-touched:not(form):not([formArrayName]):not([formGroupName])')?.focus());
  }

  toMyCastings(): void {
    void this.router.navigate(['/producer/casting']);
  }
}

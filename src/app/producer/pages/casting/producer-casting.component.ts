import { ChangeDetectorRef, Component, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ActionMenuComponent, ActionMenuItem } from '../../../shared/components/action-menu/action-menu.component';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { CastingService } from '../../services/casting.service';
import { PaymentModalComponent } from '../../../shared/components/payment-modal/payment-modal.component';
import { CastingCall, ServicePurchase } from '../../../shared/models/marketplace.interface';
import {
  CastingPublicationState, castingDisplayStatus, castingPublicationClass, castingPublicationState,
} from '../../../shared/utils/marketplace-status';
import { marketplaceErrorMessage } from '../../../shared/utils/marketplace-error';
import { ToastService } from '../../../shared/services/toast.service';

export type CastingFilter = 'all' | 'draft' | 'published' | 'closed';

/** Which list tab a call belongs to (removed calls only show under "All"). */
export function castingFilterOf(state: CastingPublicationState): Exclude<CastingFilter, 'all'> | null {
  if (state === 'published') return 'published';
  if (state === 'closed') return 'closed';
  if (state === 'removed') return null;
  return 'draft';
}

/**
 * My Castings: every call this producer created, by state. New calls and
 * draft edits go through the Post Casting wizard; publishing is the fee
 * payment, after which the server publishes the call.
 */
@Component({
  selector: 'app-producer-casting',
  standalone: true,
  imports: [ActionMenuComponent, CommonModule, RouterLink, TranslatePipe, PaymentModalComponent],
  templateUrl: './producer-casting.component.html',
  styleUrls: ['../../../shared/styles/marketplace-page.scss', '../../../shared/styles/casting-management-table.scss', './producer-casting.component.scss'],
})
export class ProducerCastingComponent implements OnInit {
  private readonly casting = inject(CastingService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly changeDetector = inject(ChangeDetectorRef);
  @ViewChild('actionDialog') private actionDialog?: ElementRef<HTMLDialogElement>;

  readonly filters: CastingFilter[] = ['all', 'published', 'draft', 'closed'];
  readonly publicationState = castingPublicationState;
  readonly publicationClass = castingPublicationClass;
  readonly displayStatus = castingDisplayStatus;

  calls       = signal<CastingCall[]>([]);
  loading     = signal(true);
  error       = signal<string | null>(null);
  filter      = signal<CastingFilter>('all');
  purchase    = signal<ServicePurchase | null>(null);
  confirmation = signal<{ call: CastingCall; type: 'close' | 'delete' } | null>(null);
  closingId   = signal<number | null>(null);
  actionError = signal<string | null>(null);

  readonly visible = computed(() => {
    const f = this.filter();
    return f === 'all' ? this.calls() : this.calls().filter(c => castingFilterOf(castingPublicationState(c)) === f);
  });

  /** Expandable row notice: red for a rejection or removal, neutral for other explained states. */
  calloutTone(state: CastingPublicationState): 'danger' | 'neutral' | null {
    if (state === 'rejected' || state === 'removed' || state === 'paymentFailed') return 'danger';
    if (state !== 'published' && state !== 'draft') return 'neutral';
    return null;
  }

  count(f: CastingFilter): number {
    return f === 'all' ? this.calls().length : this.calls().filter(c => castingFilterOf(castingPublicationState(c)) === f).length;
  }

  /** The Full plan covers casting calls (from the fee quote): Publish needs no payment. */
  castingIncluded = signal(false);

  canDelete(c: CastingCall): boolean {
    return c.status === 'draft' && !c.payment_status && !c.published_at;
  }

  rowActions(c: CastingCall): ActionMenuItem[] {
    const items: ActionMenuItem[] = [];
    const state = this.publicationState(c);
    if (c.status === 'published' || c.status === 'closed') items.push({ id: 'applications', label: 'marketplace.producerCasting.viewApplications' });
    if (c.status === 'draft' || c.status === 'rejected' || this.displayStatus(c) === 'published') {
      items.push({ id: 'edit', label: c.status === 'rejected' ? 'marketplace.producerCasting.editResend' : 'castingActions.edit' });
    }
    if (c.status === 'draft') {
      if (state === 'draft' || state === 'paymentFailed' || state === 'paid') {
        items.push({ id: 'publish', label: state === 'paid' ? 'marketplace.postCasting.publishPaid' : this.castingIncluded() ? 'marketplace.postCasting.publishIncluded' : 'marketplace.producerCasting.publish' });
      } else if (state === 'paymentPending') items.push({ id: 'refresh', label: 'marketplace.common.refresh' });
    }
    if (this.displayStatus(c) === 'published') items.push({ id: 'close', label: 'marketplace.producerCasting.close', danger: true });
    if (this.canDelete(c)) items.push({ id: 'delete', label: 'castingActions.delete', danger: true });
    if (!items.length) items.push({ id: 'none', label: 'castingActions.unavailable', disabled: true });
    return items.map(item => ({ ...item, disabled: item.disabled || this.closingId() !== null }));
  }

  runRowAction(c: CastingCall, action: { id: string; event: Event }) {
    if (this.closingId() !== null || !this.rowActions(c).some(item => item.id === action.id && !item.disabled)) return;
    switch (action.id) {
      case 'applications': void this.router.navigate(['/producer/casting', c.id]); break;
      case 'edit': void this.router.navigate(['/producer/casting', c.id, 'edit']); break;
      case 'publish': this.publish(c); break;
      case 'refresh': this.load(); break;
      case 'close': case 'delete':
        this.confirmation.set({ call: c, type: action.id });
        // Render the Cancel button before showModal selects its initial focus target.
        this.changeDetector.detectChanges();
        this.actionDialog?.nativeElement.showModal();
        break;
    }
  }

  cancelConfirmation(event?: Event) {
    if (this.closingId() !== null) { event?.preventDefault(); return; }
    this.actionDialog?.nativeElement.close();
    this.confirmation.set(null);
  }

  confirmRowAction() {
    const action = this.confirmation();
    if (!action || this.closingId() !== null) return;
    if (action.type === 'close') { this.closeCall(action.call); return; }
    if (!this.canDelete(action.call)) return;
    this.actionError.set(null);
    this.closingId.set(action.call.id);
    this.casting.deleteCall(action.call.id).subscribe({
      next: () => {
        this.closingId.set(null);
        this.cancelConfirmation();
        this.calls.update(calls => calls.filter(c => c.id !== action.call.id));
        this.toast.success('castingActions.deleted');
      },
      error: (err: unknown) => {
        this.closingId.set(null);
        this.cancelConfirmation();
        this.toast.error('marketplace.errors.actionFailed');
      },
    });
  }

  ngOnInit(): void {
    this.load();
    this.casting.getQuote('casting_announcement').subscribe({
      next: (q) => this.castingIncluded.set(!!q.included),
      error: () => { /* the fee path stays; the server decides at publish time */ },
    });
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.casting.getMyCalls().subscribe({
      next: (list) => { this.calls.set(list); this.loading.set(false); },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed');
      },
    });
  }

  /** Publish: free with the Full plan, else pay the per-call fee (the call publishes itself once paid). */
  publish(c: CastingCall): void {
    if (c.status !== 'draft' || c.payment_status === 'Pending') return;
    if (new Date(c.deadline_at).getTime() <= Date.now()) {
      this.actionError.set('marketplace.producerCasting.deadlineFuture');
      return;
    }
    this.actionError.set(null);
    if (c.payment_status === 'Completed') {
      this.publishPaid(c);
      return;
    }
    if (this.castingIncluded()) {
      this.publishWith(c, this.casting.publishWithPlan(c.id));
      return;
    }
    this.purchase.set({
      titleKey: 'marketplace.producerCasting.publishTitle',
      descriptionKey: 'marketplace.producerCasting.publishDesc',
      quote: () => this.casting.getQuote('casting_announcement'),
      pendingKey: `service:casting:${c.id}`,
      returnTo: '/producer/casting',
      initiate: (phone) => this.casting.purchaseCall(c.id, phone),
    });
  }

  /** The fee is already paid (the deadline had passed when it was confirmed): publish without paying again. */
  private publishPaid(c: CastingCall): void {
    this.publishWith(c, this.casting.submitCall(c.id));
  }

  private publishWith(c: CastingCall, request: Observable<CastingCall>): void {
    this.closingId.set(c.id);
    request.subscribe({
      next: (call) => {
        this.closingId.set(null);
        if (call.status === 'published') {
          this.toast.success('marketplace.producerCasting.publishedNotice');
        }
        this.load();
      },
      error: (err: unknown) => {
        this.closingId.set(null);
        this.toast.error('marketplace.errors.actionFailed');
      },
    });
  }

  onPaid(): void {
    this.purchase.set(null);
    this.load();
  }

  closePurchase(): void {
    this.purchase.set(null);
    this.load();
  }

  closeCall(c: CastingCall): void {
    if (this.closingId()) return;
    this.actionError.set(null);
    this.closingId.set(c.id);
    this.casting.closeCall(c.id).subscribe({
      next: () => {
        this.closingId.set(null);
        this.cancelConfirmation();
        this.toast.success('marketplace.producerCasting.closedNotice');
        this.load();
      },
      error: (err: unknown) => {
        this.closingId.set(null);
        this.cancelConfirmation();
        this.toast.error('marketplace.errors.actionFailed');
      },
    });
  }
}

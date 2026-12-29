import { ToastService } from '../../../shared/services/toast.service';
import { ToastComponent } from '../../../shared/components/toast/toast.component';
import { PaymentChannelBadgeComponent } from './payment-channel-badge.component';
import { AdminPermissionState } from '../../../core/access/admin-permission-state';
import { ADMIN_FULL } from '../../../core/access/admin-access';
import { Component, DestroyRef, ElementRef, EventEmitter, Input, OnChanges, Output, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AdminPaymentsService, PaymentDetail, RefundMethod, RefundRow } from '../../services/admin-payments.service';
import { apiErrorMessage } from '../../../shared/utils/api-error';

import { ModalBackdropDirective } from '../../../shared/directives/modal-backdrop.directive';
/**
 * One payment: what it bought, its refunds and the admin actions on it. The server decides every
 * outcome (refund limits, provider support, status); this component only shows what it answers.
 */
@Component({
  selector: 'app-payment-detail-drawer',
  standalone: true,
  imports: [PaymentChannelBadgeComponent, ModalBackdropDirective, CommonModule, FormsModule, TranslatePipe, ToastComponent],
  templateUrl: './payment-detail-drawer.component.html',
  styleUrl: './admin-payments.component.scss',
})
export class PaymentDetailDrawerComponent implements OnChanges {
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AdminPermissionState);
  canMutate(): boolean { return this.auth.hasPermission(ADMIN_FULL); }
  private readonly payments = inject(AdminPaymentsService);
  private readonly translate = inject(TranslateService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private closeTimer?: ReturnType<typeof setTimeout>;
  readonly toastOutlet = Symbol('payment-detail');
  private releaseToastOutlet?: () => void;

  @Input({ required: true }) paymentId!: number;
  @Output() closed = new EventEmitter<void>();
  @Output() changed = new EventEmitter<void>();

  detail = signal<PaymentDetail | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);
  busy = signal(false);
  actionError = signal<string | null>(null);
  readonly closing = signal(false);
  refundOpen = signal(false);
  feeOpen = signal(false);
  feeAmount: number | null = null;
  feeReference = '';
  feeRefundId: number | null = null;
  refundAmount = 0;
  refundReason = '';
  refundMethod: RefundMethod = 'manual';

  /** Refund being confirmed or failed (manual refunds). */
  resolving = signal<{ refund: RefundRow; action: 'complete' | 'fail' } | null>(null);
  resolveText = '';

  constructor() {
    afterNextRender(() => {
      this.dialog().nativeElement.showModal();
      this.releaseToastOutlet = this.toast.useModalOutlet(this.toastOutlet);
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.closeTimer);
      this.releaseToastOutlet?.();
    });
  }

  ngOnChanges(): void {
    this.load();
  }

  requestClose(event?: Event): void {
    event?.preventDefault();
    if (this.closing()) return;
    this.closing.set(true);
    const window = this.dialog().nativeElement.ownerDocument.defaultView;
    if (window?.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.finishClose();
    } else {
      // Also finish when the browser skips or interrupts the CSS transition.
      this.closeTimer = setTimeout(() => this.finishClose(), 350);
    }
  }

  onPanelTransitionEnd(event: TransitionEvent): void {
    if (this.closing() && event.target === event.currentTarget && event.propertyName === 'transform') {
      this.finishClose();
    }
  }

  private finishClose(): void {
    clearTimeout(this.closeTimer);
    this.dialog().nativeElement.close();
    this.releaseToastOutlet?.();
    this.releaseToastOutlet = undefined;
    this.closed.emit();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.payments.detail(this.paymentId).subscribe({
      next: (d) => {
        this.detail.set(d);
        this.loading.set(false);
        this.refundAmount = d.refundable_amount;
        this.refundMethod = d.provider_refunds_supported ? 'provider' : 'manual';
      },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err) ?? this.translate.instant('admin.payments.loadFailed'));
      },
    });
  }

  async copyReference(reference: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(reference);
      this.toast.success('admin.payments.referenceCopied');
    } catch {
      this.toast.error('admin.payments.referenceCopyFailed');
    }
  }

  submitFee(): void {
    if (this.feeAmount === null || this.feeAmount < 0) return;
    const body: { amount: number; reference?: string; refund_id?: number } = { amount: Math.round(this.feeAmount) };
    if (this.feeReference.trim()) body.reference = this.feeReference.trim();
    if (this.feeRefundId !== null) body.refund_id = this.feeRefundId;
    this.run(this.payments.recordFee(this.paymentId, body), 'admin.fees.saved', () => {
      this.feeOpen.set(false);
      this.feeAmount = null;
      this.feeReference = '';
      this.feeRefundId = null;
    });
  }

  recheck(): void {
    this.run(this.payments.recheck(this.paymentId), 'admin.payments.rechecked');
  }

  submitRefund(): void {
    const d = this.detail();
    if (!d) return;
    if (!this.refundReason.trim()) { this.actionError.set(this.translate.instant('admin.payments.reasonRequired')); return; }
    const amount = Math.floor(Number(this.refundAmount));
    if (!(amount >= 1 && amount <= d.refundable_amount)) {
      this.actionError.set(this.translate.instant('admin.payments.amountRange', { max: d.refundable_amount }));
      return;
    }
    this.run(this.payments.requestRefund(this.paymentId, { amount, reason: this.refundReason.trim(), method: this.refundMethod }),
      'admin.payments.refundRequested', () => { this.refundOpen.set(false); this.refundReason = ''; });
  }

  startResolve(refund: RefundRow, action: 'complete' | 'fail'): void {
    this.resolveText = '';
    this.actionError.set(null);
    this.resolving.set({ refund, action });
  }

  confirmResolve(): void {
    const r = this.resolving();
    if (!r) return;
    const text = this.resolveText.trim();
    if (!text) {
      this.actionError.set(this.translate.instant(r.action === 'complete' ? 'admin.payments.referenceRequired' : 'admin.payments.reasonRequired'));
      return;
    }
    const req = r.action === 'complete'
      ? this.payments.completeRefund(r.refund.id, text)
      : this.payments.failRefund(r.refund.id, text);
    this.run(req, r.action === 'complete' ? 'admin.payments.refundCompleted' : 'admin.payments.refundFailed',
      () => this.resolving.set(null));
  }

  private run(req: import('rxjs').Observable<unknown>, noticeKey: string, after?: () => void): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set(null);
    req.subscribe({
      next: () => {
        this.busy.set(false);
        after?.();
        this.toast.success(noticeKey);
        this.load();
        this.changed.emit();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error('admin.payments.actionFailed');
      },
    });
  }
}

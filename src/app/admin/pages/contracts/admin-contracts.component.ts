import { ToastService } from '../../../shared/services/toast.service';
import { Component, inject, signal, computed, OnInit, ViewChild, ElementRef, HostListener } from '@angular/core';
import { CommonModule, DOCUMENT } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ModalBackdropDirective } from '../../../shared/directives/modal-backdrop.directive';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminService } from '../../services/admin.service';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { IdentityDocumentDialogComponent } from '../../shared/components/identity-document/identity-document-dialog.component';
import { ProducerContractItem } from '../../models/admin.interface';
import { ActionMenuComponent, ActionMenuItem } from '../../../shared/components/action-menu/action-menu.component';

type ContractFilter = 'all' | 'active' | 'expiring' | 'expired' | 'renewed' | 'terminated' | 'none';

@Component({
  selector: 'app-admin-contracts',
  standalone: true,
  imports: [CommonModule, FormsModule, ModalBackdropDirective, TranslatePipe, AdminSectionTabsComponent, IdentityDocumentDialogComponent, ActionMenuComponent],
  templateUrl: './admin-contracts.component.html',
  styleUrl: './admin-contracts.component.scss',
})
export class AdminContractsComponent implements OnInit {
  private readonly toast = inject(ToastService);
  private readonly adminService = inject(AdminService);
  private readonly document = inject(DOCUMENT);
  private previousFocus: HTMLElement | null = null;
  private dialog?: HTMLElement;

  @ViewChild('terminationDialog') set terminationDialog(ref: ElementRef<HTMLElement> | undefined) {
    this.dialog = ref?.nativeElement;
    if (this.dialog) queueMicrotask(() => this.dialog?.querySelector<HTMLTextAreaElement>('textarea')?.focus());
  }

  @HostListener('document:keydown', ['$event'])
  trapFocus(event: KeyboardEvent) {
    if (event.key !== 'Tab' || !this.dialog) return;
    const elements = this.dialog.querySelectorAll<HTMLElement>('textarea:not(:disabled), button:not(:disabled)');
    const first = elements[0];
    const last = elements[elements.length - 1];
    if (!first) { event.preventDefault(); this.dialog.focus(); return; }
    if (event.shiftKey && this.document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && this.document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  contracts = signal<ProducerContractItem[]>([]);
  loading   = signal(true);
  error     = signal<string | null>(null);
  filter    = signal<ContractFilter>('all');
  /** Contract whose identity document is open. */
  viewing   = signal<ProducerContractItem | null>(null);
  expanded = signal<number | null>(null);
  terminating = signal<ProducerContractItem | null>(null);
  saving = signal(false);
  terminationError = signal<string | null>(null);
  reason = '';

  rowActions(c: ProducerContractItem): ActionMenuItem[] {
    const items: ActionMenuItem[] = [
      { id: 'review', label: this.expanded() === c.id ? 'admin.contractsPage.closeReview' : 'admin.contractsPage.reviewContract' },
    ];
    if (c.has_identity_document) items.push({ id: 'identity', label: 'admin.contractsPage.viewDocument' });
    if (this.canTerminate(c)) items.push({ id: 'terminate', label: 'admin.contractsPage.terminate', danger: true });
    return items.map(item => ({ ...item, disabled: this.saving() }));
  }

  runRowAction(c: ProducerContractItem, action: { id: string; event: Event }): void {
    if (!this.rowActions(c).some(item => item.id === action.id && !item.disabled)) return;
    switch (action.id) {
      case 'review': this.expanded.set(this.expanded() === c.id ? null : c.id); break;
      case 'identity': this.viewing.set(c); break;
      case 'terminate': this.openTermination(c); break;
    }
  }

  openTermination(c: ProducerContractItem) {
    if (!this.canTerminate(c)) return;
    this.previousFocus = this.document.activeElement as HTMLElement | null;
    this.reason = '';
    this.terminationError.set(null);
    this.terminating.set(c);
  }

  closeTermination() {
    if (!this.saving()) {
      this.terminating.set(null);
      this.previousFocus?.focus();
    }
  }

  canTerminate(c: ProducerContractItem): boolean {
    return ['active', 'expiring'].includes(this.contractState(c));
  }

  terminate() {
    const c = this.terminating();
    if (!c || !this.canTerminate(c) || this.saving() || !this.reason.trim() || this.reason.trim().length > 2000) return;
    this.saving.set(true);
    this.terminationError.set(null);
    this.adminService.terminateContract(c.id, this.reason.trim()).subscribe({
      next: result => {
        this.contracts.update(rows => rows.map(row => row.id === c.id ? { ...result.contract, renewal_status: 'terminated' } : row));
        this.saving.set(false);
        this.closeTermination();
        this.toast.success('admin.contractsPage.terminateSuccess');
      },
      error: () => {
        this.saving.set(false);
        this.terminationError.set('admin.contractsPage.terminateFailed');
      },
    });
  }

  filtered = computed(() => {
    const f = this.filter();
    if (f === 'all') return this.contracts();
    return this.contracts().filter(c => this.contractState(c) === f);
  });

  filterCount = (f: ContractFilter) =>
    f === 'all'
      ? this.contracts().length
      : this.contracts().filter(c => this.contractState(c) === f).length;

  ngOnInit() {
    this.load();
  }

  load() {
    this.loading.set(true);
    this.error.set(null);
    this.adminService.getProducerContracts().subscribe({
      next:  (data) => { this.contracts.set(data); this.loading.set(false); },
      error: ()     => { this.error.set('admin.contractsPage.loadFailed'); this.loading.set(false); },
    });
  }

  contractState(c: ProducerContractItem): Exclude<ContractFilter, 'all'> {
    if (c.renewal_status === 'expiring-soon') return 'expiring';
    if (c.renewal_status === 'renewal-required') return 'expired';
    if (c.renewal_status) return c.renewal_status;
    if (c.status === 'terminated') return 'terminated';
    if (!c.signed_at) return 'none';
    return c.status === 'expired' ? 'expired' : 'active';
  }

  stateLabel(state: string): string {
    if (state === 'terminated') return 'admin.contractsPage.terminated';
    if (state === 'active')   return 'admin.contractsPage.active';
    if (state === 'expiring') return 'admin.contractsPage.expiringSoon';
    if (state === 'expired')  return 'admin.contractsPage.renewalRequired';
    if (state === 'renewed')  return 'admin.contractsPage.renewed';
    return 'admin.contractsPage.notSigned';
  }

  stateClass(state: string): string {
    if (state === 'terminated') return 'badge-terminated';
    if (state === 'active' || state === 'renewed') return 'badge-active';
    if (state === 'expiring') return 'badge-expiring';
    if (state === 'expired')  return 'badge-expired';
    return 'badge-none';
  }

  typeLabel(type: ProducerContractItem['identity_document_type']): string {
    return type === 'passport' ? 'admin.contractsPage.typePassport' : 'admin.contractsPage.typeNationalId';
  }

  methodLabel(method: ProducerContractItem['signature_method']): string {
    if (method === 'id_document') return 'admin.contractsPage.methodIdDocument';
    return method === 'drawn' ? 'admin.contractsPage.methodDrawn' : 'admin.contractsPage.methodPhoto';
  }

  formatDate(iso: string | null): string {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Kigali' });
  }

  getInitials(name: string): string {
    return name?.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2) ?? '??';
  }
}

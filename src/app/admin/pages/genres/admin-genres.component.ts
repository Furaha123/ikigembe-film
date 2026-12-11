import { ToastService } from '../../../shared/services/toast.service';
import { Component, ElementRef, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  AdminGenre, AdminGenrePage, AdminGenresService, GenreStatusFilter,
} from '../../services/admin-genres.service';
import { ModalBackdropDirective } from '../../../shared/directives/modal-backdrop.directive';
import { AdminSectionTabsComponent } from '../../shared/components/admin-section-tabs.component';
import { apiErrorMessage, firstFieldError } from '../../../shared/utils/api-error';
import { ActionMenuComponent, ActionMenuItem } from '../../../shared/components/action-menu/action-menu.component';
import { TranslatePipe } from '@ngx-translate/core';

const PAGE_SIZE = 25;

/** A readable message for a failed genre call (`{ error }`, `{ name: [...] }`, or a fallback). */
export function genreErrorMessage(err: unknown, fallback: string): string {
  return apiErrorMessage(err) ?? firstFieldError(err) ?? fallback;
}

/**
 * Genre vocabulary (audited). Films keep their genre names; renaming rewrites them, deactivating hides a
 * genre from the catalog filter and the film editors, and only unused genres can be deleted.
 */
@Component({
  selector: 'app-admin-genres',
  standalone: true,
  imports: [CommonModule, FormsModule, ModalBackdropDirective, AdminSectionTabsComponent, ActionMenuComponent, TranslatePipe],
  templateUrl: './admin-genres.component.html',
  styleUrls: ['../payments/admin-payments.component.scss', './admin-genres.component.scss'],
})
export class AdminGenresComponent implements OnInit {
  private readonly toast = inject(ToastService);
  private readonly api = inject(AdminGenresService);
  @ViewChild('deleteDialog') private deleteDialog?: ElementRef<HTMLDialogElement>;

  q = '';
  status: GenreStatusFilter = '';
  page = 1;

  data = signal<AdminGenrePage | null>(null);
  loading = signal(true);
  error = signal<string | null>(null);

  // Create
  newName = '';
  newSortOrder: number | null = null;
  creating = signal(false);
  createError = signal<string | null>(null);

  // Edit dialog
  editing = signal<AdminGenre | null>(null);
  editName = '';
  editSortOrder = 0;
  saving = signal(false);
  editError = signal<string | null>(null);

  // Row actions
  busyId = signal<number | null>(null);
  rowError = signal<{ id: number; message: string } | null>(null);
  confirmDeleteId = signal<number | null>(null);
  readonly deletingGenre = computed(() => this.data()?.results.find(g => g.id === this.confirmDeleteId()) ?? null);

  rowActions(genre: AdminGenre): ActionMenuItem[] {
    return [
      { id: 'edit', label: 'genreActions.edit' },
      { id: 'toggle', label: genre.is_active ? 'genreActions.deactivate' : 'genreActions.activate' },
      { id: 'delete', label: 'genreActions.delete', danger: true },
    ].map(item => ({ ...item, disabled: this.busyId() !== null || this.saving() || this.loading() }));
  }

  runRowAction(genre: AdminGenre, action: { id: string; event: Event }): void {
    if (!this.rowActions(genre).some(item => item.id === action.id && !item.disabled)) return;
    switch (action.id) {
      case 'edit': this.openEdit(genre); break;
      case 'toggle': this.toggleActive(genre); break;
      case 'delete': this.askDelete(genre); break;
    }
  }

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.api.list({ q: this.q.trim(), status: this.status, page: this.page, page_size: PAGE_SIZE }).subscribe({
      next: (d) => { this.data.set(d); this.loading.set(false); },
      error: (err: unknown) => {
        this.loading.set(false);
        this.error.set(genreErrorMessage(err, 'Could not load genres.'));
      },
    });
  }

  search(page = 1): void {
    this.page = page;
    this.load();
  }

  reset(): void {
    this.q = '';
    this.status = '';
    this.search();
  }

  create(): void {
    const name = this.newName.trim();
    if (!name) { this.createError.set('Enter a genre name.'); return; }
    this.creating.set(true);
    this.createError.set(null);
    const order = this.newSortOrder;
    const body = order !== null && order !== undefined ? { name, sort_order: order } : { name };
    this.api.create(body).subscribe({
      next: (g) => {
        this.creating.set(false);
        this.newName = '';
        this.newSortOrder = null;
        this.toast.success('feedback.genreAdded', { name: g.name });
        this.load();
      },
      error: (err: unknown) => {
        this.creating.set(false);
        this.createError.set(genreErrorMessage(err, 'Could not add this genre.'));
      },
    });
  }

  openEdit(genre: AdminGenre): void {
    this.editing.set(genre);
    this.editName = genre.name;
    this.editSortOrder = genre.sort_order;
    this.editError.set(null);
  }

  closeEdit(): void {
    this.editing.set(null);
  }

  saveEdit(): void {
    const genre = this.editing();
    if (!genre) return;
    const name = this.editName.trim();
    if (!name) { this.editError.set('Enter a genre name.'); return; }
    const body: { name?: string; sort_order?: number } = {};
    if (name !== genre.name) body.name = name;
    if (this.editSortOrder !== genre.sort_order) body.sort_order = this.editSortOrder;
    if (!Object.keys(body).length) { this.closeEdit(); return; }
    this.saving.set(true);
    this.editError.set(null);
    this.api.update(genre.id, body).subscribe({
      next: (g) => {
        this.saving.set(false);
        this.replace(g);
        this.closeEdit();
        if (body.name && g.film_count) {
          this.toast.success('feedback.genreRenamed', { name: g.name, count: g.film_count });
        } else {
          this.toast.success('feedback.genreSaved', { name: g.name });
        }
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.editError.set(genreErrorMessage(err, 'Could not save this genre.'));
      },
    });
  }

  toggleActive(genre: AdminGenre): void {
    if (this.busyId() !== null) return;
    this.busyId.set(genre.id);
    this.rowError.set(null);
    this.api.update(genre.id, { is_active: !genre.is_active }).subscribe({
      next: (g) => {
        this.busyId.set(null);
        this.replace(g);
        this.toast.success(g.is_active ? 'feedback.genreActivated' : 'feedback.genreHidden', { name: g.name });
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.toast.error('marketplace.errors.actionFailed');
      },
    });
  }

  askDelete(genre: AdminGenre): void {
    if (this.busyId() !== null) return;
    this.rowError.set(null);
    this.confirmDeleteId.set(genre.id);
    this.deleteDialog?.nativeElement.showModal();
  }

  cancelDelete(event?: Event): void {
    if (this.busyId() !== null) { event?.preventDefault(); return; }
    this.deleteDialog?.nativeElement.close();
    this.confirmDeleteId.set(null);
  }

  delete(genre: AdminGenre): void {
    if (this.busyId() !== null || this.confirmDeleteId() !== genre.id) return;
    this.busyId.set(genre.id);
    this.rowError.set(null);
    this.api.remove(genre.id).subscribe({
      next: () => {
        this.busyId.set(null);
        this.cancelDelete();
        this.toast.success('feedback.genreDeleted', { name: genre.name });
        this.load();
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.cancelDelete();
        this.rowError.set({ id: genre.id, message: genreErrorMessage(err, 'Could not delete this genre.') });
      },
    });
  }

  private replace(genre: AdminGenre): void {
    this.data.update(d => d && { ...d, results: d.results.map(g => (g.id === genre.id ? genre : g)) });
  }
}

import { Component, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminUserRow, CreateAdminPayload } from '../../models/admin.interface';
import { AdminService } from '../../services/admin.service';
import { apiErrorMessage, firstFieldError } from '../../../shared/utils/api-error';

@Component({
  selector: 'app-create-admin-dialog',
  imports: [FormsModule, TranslatePipe],
  templateUrl: './create-admin-dialog.component.html',
  styleUrl: './create-admin-dialog.component.scss',
})
export class CreateAdminDialogComponent {
  private readonly adminService = inject(AdminService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly created = output<AdminUserRow>();
  readonly saving = signal(false);
  readonly error = signal('');
  readonly failed = signal(false);
  fields = this.emptyFields();

  open() {
    this.fields = this.emptyFields();
    this.error.set('');
    this.failed.set(false);
    this.dialog().nativeElement.showModal();
  }

  cancel() {
    if (!this.saving()) this.dialog().nativeElement.close();
  }

  onCancel(event: Event) {
    event.preventDefault();
    this.cancel();
  }

  resetPassword() { this.fields.password = ''; }

  submit() {
    if (this.saving()) return;
    this.error.set('');
    this.failed.set(false);
    this.saving.set(true);
    this.adminService.createAdmin({ ...this.fields, full_name: this.fields.full_name.trim() }).subscribe({
      next: user => {
        this.saving.set(false);
        this.dialog().nativeElement.close();
        this.created.emit(user);
      },
      error: err => {
        this.error.set(apiErrorMessage(err) ?? firstFieldError(err) ?? '');
        this.failed.set(true);
        this.saving.set(false);
      },
    });
  }

  private emptyFields(): CreateAdminPayload {
    return { full_name: '', email: '', password: '', confirm_admin: false };
  }
}

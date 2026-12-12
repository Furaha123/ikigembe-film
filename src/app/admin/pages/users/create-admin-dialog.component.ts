import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AdminUserRow, CreateAdminPayload } from '../../models/admin.interface';
import { AdminService } from '../../services/admin.service';
import { apiErrorMessage } from '../../../shared/utils/api-error';

type AdminField = keyof CreateAdminPayload;

@Component({
  selector: 'app-create-admin-dialog',
  imports: [ReactiveFormsModule, TranslatePipe],
  templateUrl: './create-admin-dialog.component.html',
  styleUrl: './create-admin-dialog.component.scss',
})
export class CreateAdminDialogComponent {
  private readonly adminService = inject(AdminService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly fb = inject(FormBuilder).nonNullable;

  readonly created = output<AdminUserRow>();
  readonly saving = signal(false);
  readonly error = signal('');
  readonly serverErrors = signal<Partial<Record<AdminField, string>>>({});
  readonly form = this.fb.group({
    full_name: ['', [Validators.required, Validators.pattern(/\S/), Validators.maxLength(301)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(254)]],
    password: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(128)]],
    confirm_admin: [false, Validators.requiredTrue],
  });

  open(): void {
    this.reset();
    this.dialog().nativeElement.showModal();
  }

  cancel(): void {
    if (!this.saving()) this.dialog().nativeElement.close();
  }

  onCancel(event: Event): void {
    event.preventDefault();
    this.cancel();
  }

  reset(): void {
    this.form.reset();
    this.serverErrors.set({});
    this.error.set('');
  }

  clearFieldError(field: AdminField): void {
    if (this.serverErrors()[field]) {
      this.serverErrors.update(errors => ({ ...errors, [field]: undefined }));
    }
  }

  fieldError(field: AdminField): string | undefined {
    const control = this.form.controls[field];
    if (this.serverErrors()[field]) return this.serverErrors()[field];
    if (!control.touched || control.valid) return undefined;

    if (field === 'confirm_admin') return 'admin.access.confirmRoleRequired';
    if (control.hasError('required') || control.hasError('pattern')) return 'admin.access.fieldRequired';
    if (control.hasError('email')) return 'admin.access.invalidEmail';
    if (control.hasError('minlength')) return 'admin.users.passwordHint';
    return 'admin.access.fieldTooLong';
  }

  submit(): void {
    if (this.saving()) return;
    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    this.error.set('');
    this.serverErrors.set({});
    this.saving.set(true);
    const fields = this.form.getRawValue();
    this.adminService.createAdmin({
      ...fields, full_name: fields.full_name.trim(), email: fields.email.trim(),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: user => {
        this.saving.set(false);
        this.reset();
        this.dialog().nativeElement.close();
        this.created.emit(user);
      },
      error: error => {
        this.saving.set(false);
        const errors: Partial<Record<AdminField, string>> = {};
        const body: unknown = error instanceof HttpErrorResponse ? error.error : null;
        if (body && typeof body === 'object') {
          for (const field of Object.keys(this.form.controls) as AdminField[]) {
            const value: unknown = (body as Record<string, unknown>)[field];
            const message: unknown = Array.isArray(value) ? value.filter(item => typeof item === 'string').join(' ') : value;
            if (typeof message === 'string' && message) errors[field] = message;
          }
        }
        this.serverErrors.set(errors);
        if (!Object.keys(errors).length) this.error.set(apiErrorMessage(error) ?? 'admin.users.createFailed');
      },
    });
  }
}

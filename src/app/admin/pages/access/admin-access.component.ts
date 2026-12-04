import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';
import { ADMIN_ASSIGN, ADMIN_CREATE } from '../../../core/access/admin-access';
import { apiErrorMessage } from '../../../shared/utils/api-error';
import { AdminService } from '../../services/admin.service';
import { CreateAdminDialogComponent } from '../users/create-admin-dialog.component';

@Component({
  selector: 'app-admin-access',
  imports: [FormsModule, TranslatePipe, CreateAdminDialogComponent],
  template: `
    <section class="grid max-w-xl gap-5">
      <h1>{{ 'admin.access.title' | translate }}</h1>
      @if (canCreate()) {
        <button type="button" (click)="createDialog.open()">{{ 'admin.access.create' | translate }}</button>
      }
      <app-create-admin-dialog #createDialog (created)="adminCreated($event.id)" />

      @if (canAssign()) {
        <form class="grid gap-3" (ngSubmit)="load()">
          <label for="admin-id">{{ 'admin.access.accountId' | translate }}</label>
          <input id="admin-id" name="adminId" type="number" min="1" step="1" [(ngModel)]="targetId"
                 (ngModelChange)="selectedId.set(null)" [disabled]="busy()" required>
          <button type="submit" [disabled]="busy() || !targetId">{{ 'admin.access.load' | translate }}</button>
        </form>
        @if (selectedId() !== null) {
          <fieldset class="grid gap-2" [disabled]="busy()">
            <legend>{{ 'admin.access.groups' | translate }}</legend>
            @for (group of choices(); track group) {
              <label>
                <input #choice type="checkbox" [checked]="groups().includes(group)"
                       (change)="toggle(group, choice.checked)">
                {{ ('admin.access.groupNames.' + group) | translate }}
              </label>
            }
            <button type="button" (click)="save()">{{ 'admin.access.save' | translate }}</button>
          </fieldset>
        }
      }
      @if (notice()) { <p role="status">{{ notice() | translate }}</p> }
      @if (error()) { <p role="alert">{{ error() | translate }}</p> }
    </section>
  `,
})
export class AdminAccessComponent {
  private readonly auth = inject(AuthService);
  private readonly api = inject(AdminService);

  readonly canCreate = computed(() => this.auth.hasPermission(ADMIN_CREATE));
  readonly canAssign = computed(() => this.auth.hasPermission(ADMIN_ASSIGN));
  readonly busy = signal(false);
  readonly selectedId = signal<number | null>(null);
  readonly choices = signal<string[]>([]);
  readonly groups = signal<string[]>([]);
  readonly notice = signal('');
  readonly error = signal('');
  targetId = Number(inject(ActivatedRoute).snapshot.queryParamMap.get('id')) || null;

  adminCreated(id: number): void {
    this.targetId = id;
    this.selectedId.set(null);
    this.notice.set('admin.access.created');
  }

  load(): void {
    const id = this.targetId;
    if (!this.canAssign() || this.busy() || id === null || !Number.isSafeInteger(id) || id < 1) return;
    this.selectedId.set(null);
    this.begin();
    this.api.getAdminAuthorization(id).subscribe({
      next: ({ choices, groups }) => {
        this.choices.set(choices);
        this.groups.set(groups);
        this.selectedId.set(id);
        this.busy.set(false);
      },
      error: error => this.fail(error),
    });
  }

  toggle(group: string, selected: boolean): void {
    this.groups.update(groups => selected ? [...groups, group] : groups.filter(value => value !== group));
  }

  save(): void {
    const id = this.selectedId();
    if (!this.canAssign() || this.busy() || id === null) return;
    this.begin();
    this.api.setAdminGroups(id, this.groups()).subscribe({
      next: ({ groups }) => {
        this.groups.set(groups);
        this.busy.set(false);
        this.notice.set('admin.access.saved');
      },
      error: error => this.fail(error),
    });
  }

  private begin(): void {
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
  }

  private fail(error: unknown): void {
    this.busy.set(false);
    this.error.set(apiErrorMessage(error) ?? 'admin.access.failed');
  }
}

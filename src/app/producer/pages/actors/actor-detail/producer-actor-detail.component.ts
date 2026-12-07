import { TalentVideoPreviewComponent } from '../../../../shared/components/talent-video-preview.component';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CastingService } from '../../../services/casting.service';
import { VideoPlayerComponent } from '../../../../shared/components/video-player/video-player.component';
import { DirectoryActorDetail, DirectoryVideo } from '../../../../shared/models/marketplace.interface';
import { marketplaceErrorMessage } from '../../../../shared/utils/marketplace-error';
import { ReportButtonComponent } from '../../../../shared/components/report-button/report-button.component';

import { ModalBackdropDirective } from '../../../../shared/directives/modal-backdrop.directive';
@Component({
  selector: 'app-producer-actor-detail',
  standalone: true,
  imports: [TalentVideoPreviewComponent, ModalBackdropDirective, CommonModule, RouterLink, TranslatePipe, VideoPlayerComponent, ReportButtonComponent],
  templateUrl: './producer-actor-detail.component.html',
  styleUrls: ['../../../../shared/styles/marketplace-page.scss', '../../../../shared/styles/talent-video-grid.scss', './producer-actor-detail.component.scss'],
})
export class ProducerActorDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly casting = inject(CastingService);

  actor       = signal<DirectoryActorDetail | null>(null);
  loading     = signal(true);
  /** Translation key or backend message. */
  error       = signal<string | null>(null);
  /** No (or an expired) directory pass. */
  noAccess    = signal(false);
  preview     = signal<DirectoryVideo | null>(null);

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    this.casting.getActor(id).subscribe({
      next: (a) => { this.actor.set(a); this.loading.set(false); },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        if (err.status === 403) this.noAccess.set(true);
        else this.error.set(err.status === 404 ? 'marketplace.directory.actorNotFound' : (marketplaceErrorMessage(err) ?? 'marketplace.errors.loadFailed'));
      },
    });
  }
}

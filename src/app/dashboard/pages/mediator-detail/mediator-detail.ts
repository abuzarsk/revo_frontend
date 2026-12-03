import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  ROUTES,
  STORAGE_KEYS,
} from '../../../../constants';
import { environment } from '../../../../environments/environment';
import { Apiservice } from '../../../../services/apiservice';
import { readRoleId, workspaceLabel } from '../member/member-role';

interface MediatorUser {
  revo_user_id?: number;
  revo_user_name?: string;
  revo_user_email?: string;
  revo_user_phone?: string;
}

interface MediatorProfile {
  id?: number;
  name?: string;
  alias?: string;
  profile_pic?: string;
  description?: string;
  size?: number | string;
  company_size?: number | string;
  slot_in_a_month?: number | string;
  group_link?: string;
  user?: MediatorUser;
}

@Component({
  selector: 'app-mediator-detail',
  imports: [CommonModule, RouterLink],
  templateUrl: './mediator-detail.html',
  styleUrl: './mediator-detail.css',
})
export class MediatorDetail implements OnInit {
  protected readonly workspaceLabel = workspaceLabel;
  readonly mediatorsRoute = '/' + ROUTES.MEDIATORS;
  readonly imageBaseUrl = environment.imageBaseUrl;

  mediatorId = '';
  mediator: MediatorProfile | null = null;
  summary: {
    connected_users?: number;
    blocked_users?: number;
    companies_connected?: number;
    products_total?: number;
    products_promoted?: number;
    products_not_promoted?: number;
    products_demoted?: number;
  } = {};

  loading = true;
  error = '';

  private token: string | null = null;

  constructor(
    private api: Apiservice,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    const role = readRoleId() ?? Number(getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.user?.default_role);
    if (role !== ENTITY_TYPE_IDS.ADMIN) {
      this.router.navigate(['/']);
      return;
    }
    this.token = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token ?? null;
    this.route.paramMap.subscribe((params) => {
      this.mediatorId = String(params.get('id') || '');
      if (!this.mediatorId) {
        this.loading = false;
        this.error = 'Mediator not found.';
        this.cdr.markForCheck();
        return;
      }
      this.load();
    });
  }

  get logoUrl(): string | null {
    const logo = this.mediator?.profile_pic;
    if (!logo) return null;
    if (String(logo).startsWith('http://') || String(logo).startsWith('https://')) {
      return String(logo);
    }
    let path = String(logo).replace(/^\/+/, '');
    if (path.startsWith('uploads/')) path = path.slice('uploads/'.length);
    if (path.startsWith('mediators/')) path = path.slice('mediators/'.length);
    const base = this.imageBaseUrl.endsWith('/') ? this.imageBaseUrl : this.imageBaseUrl + '/';
    return `${base}mediators/${path}`;
  }

  get mediatorUsersLink(): string[] {
    return [this.mediatorsRoute, this.mediatorId, 'users'];
  }

  get mediatorProductsLink(): string[] {
    return [this.mediatorsRoute, this.mediatorId, 'products'];
  }

  formatCount(value: unknown): string {
    return new Intl.NumberFormat('en-IN').format(Number(value) || 0);
  }

  private load(): void {
    if (!this.token) {
      this.loading = false;
      this.error = 'Sign in to view mediator details.';
      return;
    }
    this.loading = true;
    this.error = '';
    this.api.getAdminMediatorDetail(this.token, this.mediatorId).subscribe({
      next: (res: any) => {
        const payload = res?.data ?? {};
        this.mediator = payload.mediator ?? null;
        this.summary = payload.summary ?? {};
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading = false;
        this.error = err?.error?.message || 'Could not load mediator details.';
        this.cdr.markForCheck();
      },
    });
  }
}

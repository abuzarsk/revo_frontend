import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  ROUTES,
  STORAGE_KEYS,
} from '../../../../constants';
import { Apiservice } from '../../../../services/apiservice';
import { readRoleId, workspaceLabel } from '../member/member-role';

type UserFilter = 'connected' | 'blocked';

interface CompanyUser {
  revo_user_id?: number;
  revo_user_name?: string;
  revo_user_email?: string;
  revo_user_phone?: string;
  connect_id?: number;
  connect_status?: number;
  created_on?: string;
  updated_on?: string;
  note?: string;
}

@Component({
  selector: 'app-company-users',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './company-users.html',
  styleUrl: './company-users.css',
})
export class CompanyUsers implements OnInit {
  protected readonly workspaceLabel = workspaceLabel;
  readonly companiesRoute = '/' + ROUTES.COMPANIES;

  companyId = '';
  companyName = '';
  users: CompanyUser[] = [];
  filter: UserFilter = 'connected';
  search = '';
  connectedCount = 0;
  blockedCount = 0;
  page = 1;
  perPage = 20;
  total = 0;
  lastPage = 1;
  loading = true;
  error = '';

  private token: string | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;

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
      this.companyId = String(params.get('id') || '');
      if (!this.companyId) {
        this.loading = false;
        this.error = 'Company not found.';
        this.cdr.markForCheck();
        return;
      }
      const status = this.route.snapshot.queryParamMap.get('status');
      this.filter = status === 'blocked' ? 'blocked' : 'connected';
      this.load(1);
    });
  }

  get companyDetailLink(): string[] {
    return [this.companiesRoute, this.companyId];
  }

  get isBlockedView(): boolean {
    return this.filter === 'blocked';
  }

  get rangeFrom(): number {
    if (!this.total) return 0;
    return (this.page - 1) * this.perPage + 1;
  }

  get rangeTo(): number {
    return Math.min(this.page * this.perPage, this.total);
  }

  setFilter(filter: UserFilter): void {
    if (this.filter === filter) return;
    this.filter = filter;
    this.search = '';
    this.load(1);
  }

  onSearchChange(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchTimer = setTimeout(() => this.load(1), 300);
  }

  submitSearch(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }
    this.load(1);
  }

  clearSearch(): void {
    if (!this.search) return;
    this.search = '';
    this.load(1);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.lastPage || page === this.page || this.loading) {
      return;
    }
    this.load(page);
  }

  formatCount(value: unknown): string {
    return new Intl.NumberFormat('en-IN').format(Number(value) || 0);
  }

  private load(page: number): void {
    if (!this.token) {
      this.loading = false;
      this.error = 'Sign in to view company users.';
      return;
    }
    this.loading = true;
    this.error = '';
    const status = this.filter === 'blocked' ? 3 : 1;
    this.api
      .getAdminCompanyUsers(this.token, this.companyId, {
        page,
        per_page: this.perPage,
        status,
        search: this.search.trim(),
      })
      .subscribe({
        next: (res: any) => {
          const payload = res?.data ?? {};
          this.companyName =
            payload.company?.name || payload.company?.alias || `Company #${this.companyId}`;
          this.users = Array.isArray(payload.data) ? payload.data : [];
          const pagination = payload.pagination ?? {};
          this.page = Number(pagination.page ?? page);
          this.perPage = Number(pagination.per_page ?? this.perPage);
          this.total = Number(pagination.total ?? this.users.length);
          this.lastPage = Math.max(1, Number(pagination.total_pages ?? 1));
          this.connectedCount = Number(payload.counts?.connected ?? 0);
          this.blockedCount = Number(payload.counts?.blocked ?? 0);
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err: { error?: { message?: string } }) => {
          this.loading = false;
          this.error = err?.error?.message || 'Could not load company users.';
          this.cdr.markForCheck();
        },
      });
  }
}

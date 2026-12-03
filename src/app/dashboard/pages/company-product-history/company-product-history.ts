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

interface ProductInfo {
  id?: number;
  name?: string;
  brand_name?: string;
}

interface SubmissionRow {
  revo_user_name?: string;
  revo_user_email?: string;
  order_id?: string;
  status?: string;
  promoted_by?: string;
  promoter_type?: string;
  created_on?: string;
  refund_submission_id?: number | string | null;
  refund_submission_count?: number;
  refund_accept_status?: number;
  refund_accept_reject_remark?: string;
  refund_screenshot?: string;
  refund_submission?: unknown;
}

@Component({
  selector: 'app-company-product-history',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './company-product-history.html',
  styleUrl: './company-product-history.css',
})
export class CompanyProductHistory implements OnInit {
  protected readonly workspaceLabel = workspaceLabel;
  readonly companiesRoute = '/' + ROUTES.COMPANIES;

  companyId = '';
  productId = '';
  product: ProductInfo | null = null;
  rows: SubmissionRow[] = [];
  search = '';
  page = 1;
  perPage = 20;
  total = 0;
  lastPage = 1;
  loading = true;
  error = '';
  counts: Record<string, number> = {};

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
      this.productId = String(params.get('productId') || '');
      if (!this.companyId || !this.productId) {
        this.loading = false;
        this.error = 'Product not found.';
        this.cdr.markForCheck();
        return;
      }
      this.load(1);
    });
  }

  get companyDetailLink(): string[] {
    return [this.companiesRoute, this.companyId];
  }

  get companyProductsLink(): string[] {
    return [this.companiesRoute, this.companyId, 'products'];
  }

  get rangeFrom(): number {
    if (!this.total) return 0;
    return (this.page - 1) * this.perPage + 1;
  }

  get rangeTo(): number {
    return Math.min(this.page * this.perPage, this.total);
  }

  onSearchChange(): void {
    if (this.searchTimer) clearTimeout(this.searchTimer);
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
    if (page < 1 || page > this.lastPage || page === this.page || this.loading) return;
    this.load(page);
  }

  formatCount(value: unknown): string {
    return new Intl.NumberFormat('en-IN').format(Number(value) || 0);
  }

  statusLabel(status: unknown): string {
    const key = String(status || '');
    const map: Record<string, string> = {
      submitted: 'Submitted',
      under_review: 'Under review',
      approved: 'Approved',
      rejected: 'Rejected',
      paid: 'Paid',
    };
    return map[key] || key || '—';
  }

  hasRefund(row: SubmissionRow): boolean {
    return Number(row.refund_submission_count || 0) > 0 || row.refund_submission_id != null;
  }

  refundStatusLabel(row: SubmissionRow): string {
    if (!this.hasRefund(row)) return 'No refund';
    const status = Number(row.refund_accept_status ?? 0);
    if (status === 1) return 'Paid';
    if (status === 2) return 'Rejected';
    return 'Under review';
  }

  refundTone(row: SubmissionRow): 'muted' | 'warning' | 'success' | 'danger' {
    if (!this.hasRefund(row)) return 'muted';
    const status = Number(row.refund_accept_status ?? 0);
    if (status === 1) return 'success';
    if (status === 2) return 'danger';
    return 'warning';
  }

  private load(page: number): void {
    if (!this.token) {
      this.loading = false;
      this.error = 'Sign in to view product history.';
      return;
    }
    this.loading = true;
    this.error = '';
    this.api
      .getAdminCompanyProductDetail(this.token, this.companyId, this.productId, {
        tab: 'submissions',
        page,
        per_page: this.perPage,
        search: this.search.trim(),
      })
      .subscribe({
        next: (res: any) => {
          const payload = res?.data ?? {};
          this.product = payload.product ?? null;
          this.rows = Array.isArray(payload.data) ? payload.data : [];
          const pagination = payload.pagination ?? {};
          this.page = Number(pagination.page ?? page);
          this.perPage = Number(pagination.per_page ?? this.perPage);
          this.total = Number(pagination.total ?? this.rows.length);
          this.lastPage = Math.max(1, Number(pagination.total_pages ?? 1));
          this.counts = payload.counts ?? {};
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err: { error?: { message?: string } }) => {
          this.loading = false;
          this.error = err?.error?.message || 'Could not load product history.';
          this.cdr.markForCheck();
        },
      });
  }
}

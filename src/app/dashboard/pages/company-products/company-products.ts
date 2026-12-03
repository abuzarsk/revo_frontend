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

type PromotionFilter = 'all' | 'promoted' | 'not_promoted' | 'demoted';

interface CompanyProduct {
  id: number;
  name?: string;
  brand_name?: string;
  product_link?: string;
  promotion_state?: string;
  promotion_label?: string;
  submission_count?: number;
  refund_submission_count?: number;
}

@Component({
  selector: 'app-company-products',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './company-products.html',
  styleUrl: './company-products.css',
})
export class CompanyProducts implements OnInit {
  protected readonly workspaceLabel = workspaceLabel;
  readonly companiesRoute = '/' + ROUTES.COMPANIES;

  companyId = '';
  companyName = '';
  products: CompanyProduct[] = [];
  filter: PromotionFilter = 'all';
  search = '';
  counts = {
    total: 0,
    promoted: 0,
    not_promoted: 0,
    demoted: 0,
  };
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
      const promotion = this.route.snapshot.queryParamMap.get('promotion');
      this.filter =
        promotion === 'promoted' || promotion === 'not_promoted' || promotion === 'demoted'
          ? promotion
          : 'all';
      this.load(1);
    });
  }

  get companyDetailLink(): string[] {
    return [this.companiesRoute, this.companyId];
  }

  get rangeFrom(): number {
    if (!this.total) return 0;
    return (this.page - 1) * this.perPage + 1;
  }

  get rangeTo(): number {
    return Math.min(this.page * this.perPage, this.total);
  }

  setFilter(filter: PromotionFilter): void {
    if (this.filter === filter) return;
    this.filter = filter;
    this.load(1);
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

  productHistoryLink(product: CompanyProduct): string[] {
    return [this.companiesRoute, this.companyId, 'products', String(product.id)];
  }

  formatCount(value: unknown): string {
    return new Intl.NumberFormat('en-IN').format(Number(value) || 0);
  }

  productTone(product: CompanyProduct): 'success' | 'warning' | 'muted' {
    const state = product.promotion_state;
    if (state === 'promoted') return 'success';
    if (state === 'demoted') return 'muted';
    return 'warning';
  }

  private load(page: number): void {
    if (!this.token) {
      this.loading = false;
      this.error = 'Sign in to view company products.';
      return;
    }
    this.loading = true;
    this.error = '';
    this.api
      .getAdminCompanyProducts(this.token, this.companyId, {
        page,
        per_page: this.perPage,
        promotion: this.filter,
        search: this.search.trim(),
      })
      .subscribe({
        next: (res: any) => {
          const payload = res?.data ?? {};
          this.companyName =
            payload.company?.name || payload.company?.alias || `Company #${this.companyId}`;
          this.products = Array.isArray(payload.data) ? payload.data : [];
          const pagination = payload.pagination ?? {};
          this.page = Number(pagination.page ?? page);
          this.perPage = Number(pagination.per_page ?? this.perPage);
          this.total = Number(pagination.total ?? this.products.length);
          this.lastPage = Math.max(1, Number(pagination.total_pages ?? 1));
          this.counts = {
            total: Number(payload.counts?.total ?? 0),
            promoted: Number(payload.counts?.promoted ?? 0),
            not_promoted: Number(payload.counts?.not_promoted ?? 0),
            demoted: Number(payload.counts?.demoted ?? 0),
          };
          this.loading = false;
          this.cdr.markForCheck();
        },
        error: (err: { error?: { message?: string } }) => {
          this.loading = false;
          this.error = err?.error?.message || 'Could not load company products.';
          this.cdr.markForCheck();
        },
      });
  }
}

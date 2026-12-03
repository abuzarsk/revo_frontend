import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  ROUTES,
  STATUS_LABELS,
  STORAGE_KEYS,
} from '../../../../constants';
import { environment } from '../../../../environments/environment';
import { Apiservice } from '../../../../services/apiservice';
import { readRoleId, workspaceLabel } from '../member/member-role';

interface CompanyUser {
  revo_user_id?: number;
  revo_user_name?: string;
  revo_user_email?: string;
  revo_user_phone?: string;
}

interface CompanyProfile {
  id?: number;
  company?: number;
  name?: string;
  alias?: string;
  logo?: string;
  description?: string;
  company_size?: number | string;
  slot_in_a_month?: number | string;
  group_link?: string;
  status?: number;
  user?: CompanyUser;
}

interface MediatorProductRow {
  id: string;
  name: string;
  brand: string;
  promoteStatus: number;
  companyLess: number | null;
  mediatorLess: number | null;
  earning: number | null;
  submissions: number;
  paidRefunds: number;
  estimatedEarning: number;
  productLink: string;
}

@Component({
  selector: 'app-company-detail',
  imports: [CommonModule, RouterLink],
  templateUrl: './company-detail.html',
  styleUrl: './company-detail.css',
})
export class CompanyDetail implements OnInit {
  protected readonly workspaceLabel = workspaceLabel;
  readonly companiesRoute = '/' + ROUTES.COMPANIES;
  readonly imageBaseUrl = environment.imageBaseUrl;

  companyId = '';
  company: CompanyProfile | null = null;
  products: MediatorProductRow[] = [];
  summary: {
    connected_users?: number;
    blocked_users?: number;
    products_total?: number;
    products_promoted?: number;
    products_not_promoted?: number;
    products_demoted?: number;
  } = {};

  loading = true;
  error = '';
  isMediator = false;
  isAdmin = false;

  private token: string | null = null;

  constructor(
    private api: Apiservice,
    private route: ActivatedRoute,
    private router: Router,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    const role =
      readRoleId() ?? Number(getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.user?.default_role);
    this.isAdmin = role === ENTITY_TYPE_IDS.ADMIN;
    this.isMediator = role === ENTITY_TYPE_IDS.MEDIATOR;
    if (!this.isAdmin && !this.isMediator) {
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
      this.load();
    });
  }

  get statusLabel(): string {
    const status = Number(this.company?.status);
    if (!Number.isFinite(status)) return '—';
    return STATUS_LABELS[status] ?? String(status);
  }

  get logoUrl(): string | null {
    const logo = this.company?.logo;
    if (!logo) return null;
    if (String(logo).startsWith('http://') || String(logo).startsWith('https://')) {
      return String(logo);
    }
    const base = this.imageBaseUrl.endsWith('/') ? this.imageBaseUrl : this.imageBaseUrl + '/';
    return base + 'companies/' + (String(logo).startsWith('/') ? String(logo).slice(1) : logo);
  }

  get companyUsersLink(): string[] {
    return [this.companiesRoute, this.companyId, 'users'];
  }

  get companyProductsLink(): string[] {
    return [this.companiesRoute, this.companyId, 'products'];
  }

  get totalEstimatedEarning(): number {
    return this.products.reduce((sum, row) => sum + row.estimatedEarning, 0);
  }

  get promotedCount(): number {
    return this.products.filter((row) => row.promoteStatus === 1).length;
  }

  formatCount(value: unknown): string {
    return new Intl.NumberFormat('en-IN').format(Number(value) || 0);
  }

  inr(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) {
      return '—';
    }
    return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value)}`;
  }

  promoteLabel(status: number): string {
    if (status === 1) return 'Promoted';
    if (status === 2) return 'Demoted';
    return 'Not promoted';
  }

  openProduct(row: MediatorProductRow): void {
    this.router.navigate(['/products', row.id]);
  }

  private load(): void {
    if (!this.token) {
      this.loading = false;
      this.error = 'Sign in to view company details.';
      return;
    }
    this.loading = true;
    this.error = '';
    if (this.isMediator) {
      this.loadMediatorCompany();
      return;
    }
    this.api.getAdminCompanyDetail(this.token, this.companyId).subscribe({
      next: (res: any) => {
        const payload = res?.data ?? {};
        this.company = payload.company ?? null;
        this.summary = payload.summary ?? {};
        this.products = [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading = false;
        this.error = err?.error?.message || 'Could not load company details.';
        this.cdr.markForCheck();
      },
    });
  }

  private loadMediatorCompany(): void {
    if (!this.token) {
      return;
    }
    forkJoin({
      connected: this.api.getMediatorConnectedCompanies(this.token).pipe(catchError(() => of(null))),
      products: this.api
        .getMediatorProducts(this.token, 1, { company_id: this.companyId }, 100)
        .pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ connected, products }) => {
        const connectedPayload = connected as any;
        const productsPayload = products as any;
        const companies = Array.isArray(connectedPayload?.data)
          ? connectedPayload.data
          : Array.isArray(connectedPayload?.data?.data)
            ? connectedPayload.data.data
            : [];
        const match = companies.find(
          (row: any) =>
            String(row?.company_id ?? row?.company ?? row?.id ?? '') === String(this.companyId),
        );
        if (!match) {
          this.loading = false;
          this.error = 'Company not found in your connected network.';
          this.cdr.markForCheck();
          return;
        }
        const matchedId = Number(match.company_id ?? match.company ?? match.id);
        this.company = {
          id: matchedId,
          company: matchedId,
          name: String(match.company_name || match.name || match.company_alias || match.alias || ''),
          alias: String(match.company_alias || match.alias || ''),
          logo: String(match.company_logo || match.logo || ''),
          description: String(match.company_description || match.description || ''),
          company_size: match.company_size ?? match.size,
          slot_in_a_month: match.company_slot_in_a_month ?? match.slot_in_a_month,
          group_link: String(match.company_group_link || match.group_link || ''),
          status: Number(match.status ?? 1),
        };
        const items = Array.isArray(productsPayload?.data?.data)
          ? productsPayload.data.data
          : Array.isArray(productsPayload?.data)
            ? productsPayload.data
            : [];
        this.products = items.map((row: any) => this.toMediatorProduct(row));
        this.summary = {
          products_total: this.products.length,
          products_promoted: this.promotedCount,
          products_not_promoted: this.products.filter((row) => row.promoteStatus !== 1).length,
        };
        this.loading = false;
        this.error = '';
        this.cdr.markForCheck();
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading = false;
        this.error = err?.error?.message || 'Could not load company details.';
        this.cdr.markForCheck();
      },
    });
  }

  private toMediatorProduct(row: any): MediatorProductRow {
    const companyLess = this.numericAmount(row?.company_less ?? row?.less);
    const mediatorLess = this.numericAmount(row?.promote_less ?? row?.mediator_less);
    const earning =
      companyLess != null && mediatorLess != null
        ? Math.round((mediatorLess - companyLess) * 100) / 100
        : null;
    const paidRefunds = Number(row?.paid_refund_count ?? 0) || 0;
    const estimatedEarning =
      earning != null && paidRefunds > 0
        ? Math.round(earning * paidRefunds * 100) / 100
        : 0;
    return {
      id: String(row?.id ?? row?.product_id ?? ''),
      name: String(row?.name || 'Product'),
      brand: String(row?.brand_name || ''),
      promoteStatus: Number(row?.promote_status ?? 0),
      companyLess,
      mediatorLess,
      earning,
      submissions: Number(row?.submission_count ?? 0) || 0,
      paidRefunds,
      estimatedEarning,
      productLink: String(row?.product_link || ''),
    };
  }

  private numericAmount(value: unknown): number | null {
    if (value == null || value === '') {
      return null;
    }
    const num = Number(value);
    return Number.isFinite(num) ? num : null;
  }
}

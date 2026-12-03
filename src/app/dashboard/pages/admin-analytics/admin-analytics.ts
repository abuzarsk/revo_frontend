import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  ROUTES,
  STORAGE_KEYS,
} from '../../../../constants';
import { readRoleId, workspaceLabel } from '../member/member-role';
import { Apiservice } from '../../../../services/apiservice';

type TrendMetric = 'submissions' | 'refunds' | 'companies';

interface Summary {
  companies_total?: number;
  companies_verified?: number;
  company_requests_pending?: number;
  mediators_total?: number;
  users_total?: number;
  products?: number;
  form_submissions?: number;
  refund_submissions?: number;
  pending_refunds?: number;
  accepted_refunds?: number;
  rejected_refunds?: number;
  approval_rate?: number;
  active_promoted_products?: number;
}

interface TrendBucket {
  label: string;
  submissions: number;
  refunds: number;
  companies: number;
}

interface MixRow {
  key: string;
  label: string;
  count: number;
}

interface CompanyRow {
  id: number;
  name: string;
  products: number;
  submissions: number;
  refunds: number;
}

@Component({
  selector: 'app-admin-analytics',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-analytics.html',
  styleUrl: './admin-analytics.css',
})
export class AdminAnalytics implements OnInit {
  protected readonly workspaceLabel = workspaceLabel;
  readonly companiesRoute = '/' + ROUTES.COMPANIES;

  period = '90';
  metric: TrendMetric = 'submissions';
  loading = true;
  error = '';

  readonly periods = [
    { value: '30', label: '30 days' },
    { value: '90', label: '90 days' },
    { value: '365', label: '12 months' },
    { value: 'all', label: 'All time' },
  ];

  readonly metrics: { value: TrendMetric; label: string }[] = [
    { value: 'submissions', label: 'Submissions' },
    { value: 'refunds', label: 'Refunds' },
    { value: 'companies', label: 'New companies' },
  ];

  summary: Summary = {};
  trend: TrendBucket[] = [];
  companiesByStatus: MixRow[] = [];
  refundMix: MixRow[] = [];
  topCompanies: CompanyRow[] = [];

  private token: string | null = null;

  constructor(
    private api: Apiservice,
    private cdr: ChangeDetectorRef,
    private router: Router,
  ) {}

  ngOnInit(): void {
    const role = readRoleId() ?? Number(getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.user?.default_role);
    if (role !== ENTITY_TYPE_IDS.ADMIN) {
      this.router.navigate(['/']);
      return;
    }
    this.token = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token ?? null;
    this.load();
  }

  get stats(): { label: string; value: string; note: string; icon: string; route: string }[] {
    return [
      {
        label: 'Companies',
        value: this.formatCount(this.summary.companies_total),
        note: `${this.formatCount(this.summary.companies_verified)} verified`,
        icon: 'fa-building',
        route: this.companiesRoute,
      },
      {
        label: 'Pending requests',
        value: this.formatCount(this.summary.company_requests_pending),
        note: 'Company role requests',
        icon: 'fa-inbox',
        route: this.companiesRoute,
      },
      {
        label: 'Submissions',
        value: this.formatCount(this.summary.form_submissions),
        note: `${this.formatCount(this.summary.products)} products`,
        icon: 'fa-file-text-o',
        route: this.companiesRoute,
      },
      {
        label: 'Refund approval',
        value: `${this.summary.approval_rate ?? 0}%`,
        note: `${this.formatCount(this.summary.pending_refunds)} pending`,
        icon: 'fa-line-chart',
        route: this.companiesRoute,
      },
    ];
  }

  get chartTitle(): string {
    return this.metrics.find((item) => item.value === this.metric)?.label || 'Trend';
  }

  get chartTotal(): string {
    return this.formatCount(this.trend.reduce((sum, row) => sum + this.metricValue(row), 0));
  }

  onPeriodChange(): void {
    this.load();
  }

  setMetric(metric: TrendMetric): void {
    this.metric = metric;
  }

  metricValue(row: TrendBucket): number {
    return Number(row[this.metric] ?? 0);
  }

  barHeight(value: number): number {
    const max = Math.max(1, ...this.trend.map((row) => this.metricValue(row)));
    return Math.max(4, (value / max) * 100);
  }

  mixShare(count: number, rows: MixRow[]): number {
    const total = rows.reduce((sum, row) => sum + Number(row.count || 0), 0);
    return total ? (count / total) * 100 : 0;
  }

  mixTotal(rows: MixRow[]): number {
    return rows.reduce((sum, row) => sum + Number(row.count || 0), 0);
  }

  formatCount(value: unknown): string {
    return new Intl.NumberFormat('en-IN').format(Number(value) || 0);
  }

  exportReport(): void {
    const lines = [
      ['Metric', 'Value'],
      ['Companies', String(this.summary.companies_total ?? 0)],
      ['Verified companies', String(this.summary.companies_verified ?? 0)],
      ['Pending company requests', String(this.summary.company_requests_pending ?? 0)],
      ['Mediators', String(this.summary.mediators_total ?? 0)],
      ['Users', String(this.summary.users_total ?? 0)],
      ['Products', String(this.summary.products ?? 0)],
      ['Form submissions', String(this.summary.form_submissions ?? 0)],
      ['Refund submissions', String(this.summary.refund_submissions ?? 0)],
      ['Pending refunds', String(this.summary.pending_refunds ?? 0)],
      ['Accepted refunds', String(this.summary.accepted_refunds ?? 0)],
      ['Rejected refunds', String(this.summary.rejected_refunds ?? 0)],
      ['Refund approval rate', `${this.summary.approval_rate ?? 0}%`],
      [],
      ['Company', 'Products', 'Submissions', 'Refunds'],
      ...this.topCompanies.map((row) => [
        row.name,
        String(row.products),
        String(row.submissions),
        String(row.refunds),
      ]),
    ];
    const csv = lines
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `revo-admin-analytics-${this.period}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private load(): void {
    if (!this.token) {
      this.loading = false;
      this.error = 'Sign in to view platform analytics.';
      return;
    }
    this.loading = true;
    this.error = '';
    this.api.getAdminAnalytics(this.token, this.period).subscribe({
      next: (res: any) => {
        const payload = res?.data ?? {};
        this.summary = payload.summary ?? {};
        this.trend = Array.isArray(payload.trend) ? payload.trend : [];
        this.companiesByStatus = Array.isArray(payload.companies_by_status)
          ? payload.companies_by_status
          : [];
        this.refundMix = Array.isArray(payload.refund_mix) ? payload.refund_mix : [];
        this.topCompanies = Array.isArray(payload.top_companies) ? payload.top_companies : [];
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (err: { error?: { message?: string } }) => {
        this.loading = false;
        this.error = err?.error?.message || 'Could not load platform analytics.';
        this.cdr.markForCheck();
      },
    });
  }
}

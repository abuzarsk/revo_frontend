import { ChangeDetectorRef, Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Observable, forkJoin } from 'rxjs';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  STORAGE_KEYS,
} from '../../../../constants';
import { Apiservice } from '../../../../services/apiservice';
import { readRoleId, workspaceLabel } from '../member/member-role';

type Metric = 'submissions' | 'orders' | 'refunds';
type SubmissionStatus = 'submitted' | 'under_review' | 'approved' | 'paid' | 'rejected';

interface StatusSlice {
  key: SubmissionStatus;
  label: string;
  count: number;
}

interface SubmissionRecord {
  id: string;
  productId: string;
  productName: string;
  company: string;
  status: SubmissionStatus;
  createdOn: string;
  price: number;
  less: number;
  refundAmount: number;
  hasRefund: boolean;
}

interface ProductRecord {
  id: string;
  name: string;
  company: string;
  promoteStatus: number;
}

interface ProductRow {
  id: string;
  name: string;
  company: string;
  listing: string;
  submissions: number;
  paid: number;
  rejected: number;
  rate: number;
  orderValue: number;
  refundValue: number;
}

interface CompanyRow {
  label: string;
  submissions: number;
  orderValue: number;
  refundValue: number;
  share: number;
}

interface ChartBucket {
  label: string;
  value: number;
  start: number;
  end: number;
}

@Component({
  selector: 'app-mediator-analytics',
  imports: [CommonModule, FormsModule],
  templateUrl: './mediator-analytics.html',
  styleUrl: './mediator-analytics.css',
})
export class MediatorAnalytics implements OnInit {
  protected readonly workspaceLabel = workspaceLabel;
  period = 'all';
  metric: Metric = 'submissions';
  loading = true;
  loadError = '';

  readonly periods = [
    { value: '30', label: '30 days' },
    { value: '90', label: '90 days' },
    { value: '365', label: '12 months' },
    { value: 'all', label: 'All time' },
  ];

  readonly metrics: { value: Metric; label: string }[] = [
    { value: 'submissions', label: 'Submissions' },
    { value: 'orders', label: 'Order value' },
    { value: 'refunds', label: 'Refund value' },
  ];

  private submissions: SubmissionRecord[] = [];
  private catalog: ProductRecord[] = [];
  private token = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token || '';

  constructor(
    private api: Apiservice,
    private cdr: ChangeDetectorRef,
    private router: Router,
  ) {}

  ngOnInit(): void {
    if (readRoleId() !== ENTITY_TYPE_IDS.MEDIATOR) {
      this.router.navigateByUrl('/');
      return;
    }
    this.load();
  }

  get stats(): { label: string; value: string; note: string; icon: string }[] {
    const promoted = this.catalog.filter((item) => item.promoteStatus === 1).length;
    return [
      {
        label: 'Submissions',
        value: this.formatCount(this.submissionTotal),
        note: `${this.formatCount(this.pendingReview)} need review`,
        icon: 'fa-file-text-o',
      },
      {
        label: 'Approval rate',
        value: `${this.approvalRate}%`,
        note: `${this.formatCount(this.accepted)} paid · ${this.formatCount(this.rejected)} rejected`,
        icon: 'fa-check',
      },
      {
        label: 'Products',
        value: String(this.catalog.length),
        note: `${promoted} promoted by you`,
        icon: 'fa-cube',
      },
      {
        label: 'Order value',
        value: this.inr(this.orderValue),
        note: `${this.formatCount(this.orderCount)} priced orders`,
        icon: 'fa-shopping-bag',
      },
      {
        label: 'Refund value',
        value: this.inr(this.refundValue),
        note: 'Product amount − less',
        icon: 'fa-undo',
      },
      {
        label: 'Companies',
        value: String(this.companies.length),
        note: 'Partners with activity in range',
        icon: 'fa-building',
      },
    ];
  }

  get statuses(): StatusSlice[] {
    const rows = this.periodSubmissions;
    const count = (key: SubmissionStatus) => rows.filter((row) => row.status === key).length;
    return [
      { key: 'submitted', label: 'Submitted', count: count('submitted') },
      { key: 'under_review', label: 'In review', count: count('under_review') },
      { key: 'paid', label: 'Paid', count: count('paid') },
      { key: 'rejected', label: 'Rejected', count: count('rejected') },
    ];
  }

  get products(): ProductRow[] {
    const rows = this.periodSubmissions;
    const known = new Map(this.catalog.map((item) => [item.id, item]));
    const ids = new Set<string>([
      ...this.catalog.map((item) => item.id),
      ...rows.map((row) => row.productId),
    ]);

    return [...ids]
      .filter((id) => id !== '')
      .map((id) => {
        const product = known.get(id);
        const productRows = rows.filter((row) => row.productId === id);
        const paid = productRows.filter((row) => row.status === 'paid').length;
        const rejected = productRows.filter((row) => row.status === 'rejected').length;
        const reviewed = paid + rejected;
        return {
          id,
          name: product?.name || productRows[0]?.productName || 'Product',
          company: product?.company || productRows[0]?.company || 'Company',
          listing: product?.promoteStatus === 1 ? 'promoted' : 'available',
          submissions: productRows.length,
          paid,
          rejected,
          rate: reviewed ? Math.round((paid / reviewed) * 100) : 0,
          orderValue: productRows.reduce((sum, row) => sum + row.price, 0),
          refundValue: productRows
            .filter((row) => row.hasRefund)
            .reduce((sum, row) => sum + row.refundAmount, 0),
        } as ProductRow;
      })
      .sort((a, b) => b.submissions - a.submissions || b.orderValue - a.orderValue);
  }

  get companies(): CompanyRow[] {
    const totals = new Map<string, CompanyRow>();
    for (const row of this.periodSubmissions) {
      const label = row.company || 'Company';
      const existing = totals.get(label) ?? {
        label,
        submissions: 0,
        orderValue: 0,
        refundValue: 0,
        share: 0,
      };
      existing.submissions += 1;
      existing.orderValue += row.price;
      if (row.hasRefund) {
        existing.refundValue += row.refundAmount;
      }
      totals.set(label, existing);
    }
    if (!totals.size) {
      for (const product of this.catalog) {
        const label = product.company || 'Company';
        if (!totals.has(label)) {
          totals.set(label, {
            label,
            submissions: 0,
            orderValue: 0,
            refundValue: 0,
            share: 0,
          });
        }
      }
    }
    const total = this.submissionTotal || 1;
    return [...totals.values()]
      .map((row) => ({
        ...row,
        share: Math.round((row.submissions / total) * 100),
      }))
      .sort(
        (a, b) =>
          b.submissions - a.submissions ||
          b.orderValue - a.orderValue ||
          a.label.localeCompare(b.label),
      );
  }

  get buckets(): ChartBucket[] {
    return this.bucketRanges().map((range) => {
      const inBucket = this.periodSubmissions.filter((row) => this.inRange(row.createdOn, range));
      const value =
        this.metric === 'submissions'
          ? inBucket.length
          : this.metric === 'orders'
            ? inBucket.reduce((sum, row) => sum + row.price, 0)
            : inBucket
                .filter((row) => row.hasRefund)
                .reduce((sum, row) => sum + row.refundAmount, 0);
      return { label: range.label, value, start: range.start, end: range.end };
    });
  }

  get chartTitle(): string {
    if (this.metric === 'orders') return 'Order value';
    if (this.metric === 'refunds') return 'Refund value';
    return 'Submissions';
  }

  get chartTotal(): string {
    const total = this.buckets.reduce((sum, bucket) => sum + bucket.value, 0);
    return this.metric === 'submissions' ? this.formatCount(total) : this.inr(total);
  }

  get chartNote(): string {
    const labels: Record<string, string> = {
      '30': '30 days',
      '90': '90 days',
      '365': '12 months',
      all: 'All time',
    };
    if (this.period === 'all') {
      return 'Monthly totals for the last 12 months';
    }
    return `Activity in the last ${(labels[this.period] ?? this.period).toLowerCase()}`;
  }

  get submissionTotal(): number {
    return this.periodSubmissions.length;
  }

  get pendingReview(): number {
    return this.periodSubmissions.filter(
      (row) => row.status === 'submitted' || row.status === 'under_review',
    ).length;
  }

  get accepted(): number {
    return this.periodSubmissions.filter((row) => row.status === 'paid').length;
  }

  get rejected(): number {
    return this.periodSubmissions.filter((row) => row.status === 'rejected').length;
  }

  get approvalRate(): number {
    const reviewed = this.accepted + this.rejected;
    return reviewed ? Math.round((this.accepted / reviewed) * 100) : 0;
  }

  get orderCount(): number {
    return this.periodSubmissions.filter((row) => row.price > 0).length;
  }

  get orderValue(): number {
    return this.periodSubmissions.reduce((sum, row) => sum + row.price, 0);
  }

  get refundValue(): number {
    return this.periodSubmissions
      .filter((row) => row.hasRefund)
      .reduce((sum, row) => sum + row.refundAmount, 0);
  }

  share(count: number): number {
    return this.submissionTotal ? Math.round((count / this.submissionTotal) * 100) : 0;
  }

  companyShare(count: number): number {
    const max = Math.max(1, ...this.companies.map((row) => row.submissions));
    return Math.round((count / max) * 100);
  }

  barHeight(value: number): number {
    const max = Math.max(1, ...this.buckets.map((bucket) => bucket.value));
    return Math.max(value > 0 ? 4 : 0, (value / max) * 100);
  }

  bucketLabel(value: number): string {
    if (this.metric === 'submissions') {
      return this.formatCount(value);
    }
    if (value >= 100000) {
      return `₹${(value / 100000).toFixed(1)}L`;
    }
    if (value >= 1000) {
      return `₹${Math.round(value / 1000)}k`;
    }
    return this.inr(value);
  }

  inr(amount: number): string {
    return `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(amount)}`;
  }

  exportReport(): void {
    const period = this.periods.find((item) => item.value === this.period)?.label ?? this.period;
    const rows = [
      ['Metric', 'Value', 'Period'],
      ...this.stats.map((stat) => [stat.label, stat.value, period]),
      ['Pending review', String(this.pendingReview), period],
      ['Paid submissions', String(this.accepted), period],
      ['Rejected submissions', String(this.rejected), period],
      ['Order value', String(this.orderValue), period],
      ['Refund value', String(this.refundValue), period],
      [],
      ['Company', 'Submissions', 'Share', 'Order value', 'Refund value'],
      ...this.companies.map((row) => [
        row.label,
        String(row.submissions),
        `${row.share}%`,
        String(row.orderValue),
        String(row.refundValue),
      ]),
      [],
      [
        'Product',
        'Company',
        'Listing',
        'Submissions',
        'Paid',
        'Rejected',
        'Approval rate',
        'Order value',
        'Refund value',
      ],
      ...this.products.map((row) => [
        row.name,
        row.company,
        row.listing,
        String(row.submissions),
        String(row.paid),
        String(row.rejected),
        `${row.rate}%`,
        String(row.orderValue),
        String(row.refundValue),
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'revo-partner-analytics.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  private get periodSubmissions(): SubmissionRecord[] {
    return this.submissions.filter((row) => this.inPeriod(row.createdOn));
  }

  private load(): void {
    if (!this.token) {
      this.loading = false;
      this.loadError = 'Please log in to view analytics.';
      this.cdr.markForCheck();
      return;
    }

    forkJoin({
      submissions: this.loadPages((page) => this.api.getMediatorSubmissions(this.token, page, 100)),
      products: this.loadPages((page) => this.api.getMediatorProducts(this.token, page, undefined)),
    }).subscribe({
      next: ({ submissions, products }) => {
        this.submissions = submissions.map((row) => this.toSubmission(row));
        this.catalog = products.map((row) => this.toProduct(row));
        this.loading = false;
        this.loadError = '';
        this.cdr.markForCheck();
      },
      error: (error: { error?: { message?: string }; message?: string }) => {
        this.submissions = [];
        this.catalog = [];
        this.loading = false;
        this.loadError = error?.error?.message || error?.message || 'Failed to load analytics.';
        this.cdr.markForCheck();
      },
    });
  }

  private loadPages(fetchPage: (page: number) => Observable<any>): Observable<any[]> {
    return new Observable((subscriber) => {
      const collected: any[] = [];
      const nextPage = (page: number) => {
        fetchPage(page).subscribe({
          next: (res: any) => {
            const payload = res?.data ?? {};
            const items = Array.isArray(payload.data) ? payload.data : [];
            collected.push(...items);
            const lastPage = Math.max(1, Number(payload.pagination?.total_pages ?? 1));
            if (page < lastPage) {
              nextPage(page + 1);
              return;
            }
            subscriber.next(collected);
            subscriber.complete();
          },
          error: (error) => subscriber.error(error),
        });
      };
      nextPage(1);
    });
  }

  private toSubmission(row: Record<string, unknown>): SubmissionRecord {
    const status = String(row['status'] || 'submitted').toLowerCase() as SubmissionStatus;
    const price = Number(row['product_price']) || 0;
    const less = Number(row['less']);
    const safeLess = Number.isFinite(less) ? less : 0;
    const expected = Number(row['expected_price']);
    const refundAmount = Number.isFinite(expected)
      ? expected
      : Math.round((price - safeLess) * 100) / 100;
    const refundCount = Number(row['refund_submission_count'] ?? 0);
    const refundId = row['refund_submission_id'];
    return {
      id: String(row['id'] ?? ''),
      productId: String(row['product_id'] ?? ''),
      productName: String(row['product_name'] || 'Product'),
      company: String(row['company_name'] || 'Company'),
      status: ['submitted', 'under_review', 'approved', 'paid', 'rejected'].includes(status)
        ? status
        : 'submitted',
      createdOn: String(row['created_on'] || row['updated_on'] || ''),
      price,
      less: safeLess,
      refundAmount: Math.max(0, refundAmount),
      hasRefund: refundCount > 0 || (refundId != null && String(refundId) !== '' && String(refundId) !== '0'),
    };
  }

  private toProduct(row: Record<string, unknown>): ProductRecord {
    const company = row['promoted_by_name'];
    const companyName =
      company && typeof company === 'object'
        ? String((company as { name?: unknown }).name || '')
        : String(company || row['company_name'] || 'Company');
    return {
      id: String(row['id'] ?? row['product_id'] ?? ''),
      name: String(row['name'] || 'Product'),
      company: companyName || 'Company',
      promoteStatus: Number(row['promote_status'] ?? 0),
    };
  }

  private inPeriod(value: string): boolean {
    if (this.period === 'all') {
      return true;
    }
    const date = this.parseDate(value);
    if (!date) {
      return false;
    }
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    start.setDate(start.getDate() - Number(this.period));
    return date.getTime() >= start.getTime();
  }

  private inRange(value: string, range: { start: number; end: number }): boolean {
    const date = this.parseDate(value);
    if (!date) {
      return false;
    }
    const time = date.getTime();
    return time >= range.start && time < range.end;
  }

  private bucketRanges(): { label: string; start: number; end: number }[] {
    const now = new Date();
    const monthly = this.period === '365' || this.period === 'all';
    const count = this.period === '30' ? 5 : this.period === '90' ? 6 : 12;
    const stepDays = this.period === '30' ? 6 : 15;

    return Array.from({ length: count }, (_, index) => {
      if (monthly) {
        const start = new Date(now.getFullYear(), now.getMonth() - (count - index - 1), 1);
        const end = new Date(start.getFullYear(), start.getMonth() + 1, 1);
        return {
          label: start.toLocaleDateString('en-GB', { month: 'short' }),
          start: start.getTime(),
          end: end.getTime(),
        };
      }
      const end = new Date(now);
      end.setHours(24, 0, 0, 0);
      end.setDate(end.getDate() - (count - index - 1) * stepDays);
      const start = new Date(end);
      start.setDate(start.getDate() - stepDays);
      return {
        label: start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
        start: start.getTime(),
        end: end.getTime(),
      };
    });
  }

  private parseDate(value: string): Date | null {
    if (!value) {
      return null;
    }
    const normalized = value.includes('T') ? value : value.replace(' ', 'T');
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private formatCount(value: number): string {
    return value.toLocaleString('en-IN');
  }
}

import {
  afterNextRender,
  Component,
  OnInit,
  computed,
  signal,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  IMAGE_FOLDERS,
  STORAGE_KEYS,
} from '../../../../constants/app.constants';
import { environment } from '../../../../environments/environment';
import { Apiservice } from '../../../../services/apiservice';

type RefundStatus = 'under_review' | 'paid' | 'rejected';

interface RefundRow {
  id: string | number;
  submission_id: string | number;
  product_name: string;
  brand_name?: string;
  company_name: string;
  revo_user_name: string;
  order_id: string;
  product_price: number | null;
  less: number | null;
  expected_price: number | null;
  review_link: string;
  status: RefundStatus;
  remark: string;
  screenshot: string;
  created_on: string;
  updated_on: string;
}

@Component({
  selector: 'app-company-refunds',
  imports: [CommonModule, FormsModule],
  templateUrl: './company-refunds.html',
  styleUrls: ['../company-portal/company-portal.css'],
})
export class CompanyRefunds implements OnInit {
  readonly ready = signal(false);
  readonly isLoading = signal(true);
  readonly loadError = signal('');
  readonly rows = signal<RefundRow[]>([]);
  readonly selectedRow = signal<RefundRow | null>(null);
  readonly querySig = signal('');
  readonly statusSig = signal<'all' | RefundStatus>('all');

  readonly pills = [
    { value: 'all' as const, label: 'All' },
    { value: 'under_review' as const, label: 'Under review' },
    { value: 'paid' as const, label: 'Refunded' },
    { value: 'rejected' as const, label: 'Rejected' },
  ];

  private token = '';
  private started = false;

  constructor(
    private api: Apiservice,
    private router: Router,
  ) {
    afterNextRender(() => {
      this.ready.set(true);
      this.start();
    });
  }

  ngOnInit(): void {}

  private start(): void {
    if (typeof window === 'undefined' || this.started) {
      return;
    }
    this.started = true;
    const tokenObj = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    this.token = tokenObj?.token || '';
    const role = Number(
      getTokenFromLocalStorage(STORAGE_KEYS.CURRENT_ROLE) ??
        tokenObj?.user?.default_role ??
        NaN,
    );
    if (role !== ENTITY_TYPE_IDS.COMPANY) {
      this.router.navigate(['/']);
      return;
    }
    this.load();
  }

  readonly filtered = computed(() => {
    const query = this.querySig().trim().toLowerCase();
    const status = this.statusSig();
    return this.rows().filter((row) => {
      if (status !== 'all' && row.status !== status) {
        return false;
      }
      if (!query) {
        return true;
      }
      const haystack = [
        row.order_id,
        row.product_name,
        row.brand_name,
        row.company_name,
        row.revo_user_name,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  });

  readonly orderValue = computed(() =>
    this.rows().reduce((sum, row) => sum + (Number(row.product_price) || 0), 0),
  );

  readonly refundsIssued = computed(() =>
    this.rows()
      .filter((row) => row.status === 'paid')
      .reduce((sum, row) => sum + (Number(row.expected_price) || 0), 0),
  );

  readonly inTransit = computed(
    () => this.rows().filter((row) => row.status === 'under_review').length,
  );

  setStatus(value: 'all' | RefundStatus): void {
    this.statusSig.set(value);
  }

  open(row: RefundRow): void {
    this.selectedRow.set(row);
  }

  close(): void {
    this.selectedRow.set(null);
  }

  money(value: number | null | undefined): string {
    if (value == null || Number.isNaN(Number(value))) {
      return '—';
    }
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    }).format(Number(value));
  }

  statusLabel(status: RefundStatus): string {
    if (status === 'paid') {
      return 'Refunded';
    }
    if (status === 'rejected') {
      return 'Rejected';
    }
    return 'Under review';
  }

  statusIcon(status: RefundStatus): string {
    if (status === 'paid') {
      return 'fa-undo';
    }
    if (status === 'rejected') {
      return 'fa-times';
    }
    return 'fa-clock-o';
  }

  formatWhen(value: string): string {
    if (!value) {
      return '—';
    }
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short' }).format(date);
  }

  statusClass(status: RefundStatus): string {
    if (status === 'paid') {
      return 'cp-badge--paid';
    }
    if (status === 'rejected') {
      return 'cp-badge--rejected';
    }
    return 'cp-badge--review';
  }

  screenshotUrl(row: RefundRow): string | null {
    if (!row.screenshot) {
      return null;
    }
    if (/^https?:\/\//i.test(row.screenshot)) {
      return row.screenshot;
    }
    const base = environment.imageBaseUrl.endsWith('/')
      ? environment.imageBaseUrl
      : `${environment.imageBaseUrl}/`;
    return `${base}${IMAGE_FOLDERS.REFUNDS}/${row.screenshot}`;
  }

  exportCsv(): void {
    const header = 'Order,Product,Member,Price,Less,Expected price,Review link,Status\n';
    const lines = this.filtered().map((row) =>
      [
        row.order_id,
        row.product_name,
        row.revo_user_name,
        row.product_price ?? '',
        row.less ?? '',
        row.expected_price ?? '',
        row.review_link,
        this.statusLabel(row.status),
      ]
        .map((value) => `"${String(value ?? '').replace(/"/g, '""')}"`)
        .join(','),
    );
    const blob = new Blob([header + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'revo-company-refunds.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  private load(): void {
    if (!this.token) {
      this.isLoading.set(false);
      this.loadError.set('Please log in to view refunds.');
      return;
    }
    this.isLoading.set(true);
    this.loadPage(1, []);
  }

  private loadPage(page: number, collected: RefundRow[]): void {
    this.api
      .getCompanyRefunds(this.token, page, 100)
      .subscribe({
        next: (res: any) => {
          const payload = res?.data ?? {};
          const items = Array.isArray(payload.data) ? payload.data : [];
          const all = collected.concat(items);
          const lastPage = Math.max(1, Number(payload.pagination?.total_pages ?? 1));
          if (page < lastPage) {
            this.loadPage(page + 1, all);
            return;
          }
          this.rows.set(all);
          this.isLoading.set(false);
          this.loadError.set('');
        },
        error: (error: { error?: { message?: string }; message?: string }) => {
          this.rows.set([]);
          this.isLoading.set(false);
          this.loadError.set(error?.error?.message || error?.message || 'Failed to load refunds.');
        },
      });
  }
}

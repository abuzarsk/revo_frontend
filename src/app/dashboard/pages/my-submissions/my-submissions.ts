import { ChangeDetectorRef, Component, OnInit, PLATFORM_ID, inject } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../../environments/environment';
import {
  ENTITY_TYPE_IDS,
  IMAGE_FOLDERS,
  getTokenFromLocalStorage,
  STORAGE_KEYS,
} from '../../../../constants';
import { parsePaginatedResponse } from '../products/products-pagination.model';
import { Apiservice } from '../../../../services/apiservice';
import { readRoleId } from '../member/member-role';

interface MemberSubmission {
  id: string;
  displayId: string;
  product: string;
  productImageUrl: string | null;
  company: string;
  when: string;
  status: string;
  statusKey: string;
}

@Component({
  selector: 'app-my-submissions',
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './my-submissions.html',
  styleUrl: './my-submissions.css',
})
export class MySubmissions implements OnInit {
  private readonly platformId = inject(PLATFORM_ID);

  rows: MemberSubmission[] = [];
  query = '';
  status = 'all';
  loading = false;
  error = '';
  page = 1;
  lastPage = 1;

  readonly statusOptions = [
    { key: 'draft', label: 'Draft' },
    { key: 'submitted', label: 'Submitted' },
    { key: 'under_review', label: 'Under review' },
    { key: 'approved', label: 'Approved' },
    { key: 'rejected', label: 'Rejected' },
    { key: 'paid', label: 'Refund paid' },
  ];

  private token: string | null = null;

  constructor(
    private router: Router,
    private api: Apiservice,
    private cdr: ChangeDetectorRef,
  ) {}

  ngOnInit(): void {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }
    if (readRoleId() !== ENTITY_TYPE_IDS.USER) {
      this.router.navigateByUrl('/');
      return;
    }
    this.token = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ)?.token ?? null;
    this.load(1);
  }

  get visible(): MemberSubmission[] {
    const query = this.query.trim().toLowerCase();
    return this.rows.filter((row) => {
      const statusOk =
        this.status === 'all' ||
        (this.status === 'action'
          ? row.statusKey === 'draft' || row.statusKey === 'rejected'
          : row.statusKey === this.status);
      const text = `${row.displayId} ${row.id} ${row.product} ${row.company} ${row.status}`.toLowerCase();
      return statusOk && (!query || text.includes(query));
    });
  }

  countFor(key: string): number {
    return this.rows.filter((row) => row.statusKey === key).length;
  }

  toggleStatus(key: string): void {
    this.status = this.status === key ? 'all' : key;
  }

  needsAction(row: MemberSubmission): boolean {
    return row.statusKey === 'draft' || row.statusKey === 'rejected';
  }

  statusLabel(row: MemberSubmission): string {
    return this.statusOptions.find((item) => item.key === row.statusKey)?.label ?? row.status;
  }

  load(page: number): void {
    if (!this.token) {
      this.error = 'Please log in to view submissions.';
      this.loading = false;
      return;
    }
    this.loading = true;
    this.error = '';
    this.api.getUserOrderHistory(this.token, page, 50).subscribe({
      next: (res: unknown) => {
        const parsed = parsePaginatedResponse(res, page);
        this.rows = parsed.items.map((item) => this.mapRow(item as Record<string, unknown>));
        this.page = parsed.currentPage;
        this.lastPage = parsed.lastPage;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => {
        this.rows = [];
        this.loading = false;
        this.error = 'Submissions could not be loaded.';
        this.cdr.markForCheck();
      },
    });
  }

  private mapRow(raw: Record<string, unknown>): MemberSubmission {
    const record = this.asRecord(raw['submission']) || raw;
    const product = this.asRecord(raw['product']) || this.asRecord(record['product']) || {};
    const refund = this.asRecord(raw['refund_submission']) || this.asRecord(record['refund_submission']) || {};

    const id = String(record['id'] ?? raw['id'] ?? record['submission_id'] ?? '');
    const refundAcceptStatus = this.readNullableNumber(
      record['refund_accept_status'] ?? refund['accept_status'],
    );
    const refundCount = this.readNumber(
      record['refund_submission_count'] ?? record['refundSubmissionCount'],
      Object.keys(refund).length > 0 || refundAcceptStatus != null ? 1 : 0,
    );
    const statusKey = this.resolveStatusKey(record, raw, refundCount, refundAcceptStatus);
    const productName = this.text(
      product['name'] ??
        product['product_name'] ??
        record['product_name'] ??
        record['revo_product_name'] ??
        raw['product_name'],
      'Submission',
    );

    return {
      id,
      displayId: this.formatSubmissionId(id),
      product: productName,
      productImageUrl: this.resolveImage(
        product['image'] ??
          product['product_image'] ??
          record['product_image'] ??
          raw['product_image'],
      ),
      company: this.text(
        record['company_alias'] ??
          record['company_name'] ??
          raw['company_name'] ??
          product['company_alias'] ??
          product['company_name'],
        'Company',
      ),
      when: this.formatWhen(
        record['updated_on'] ??
          record['updated_at'] ??
          record['created_on'] ??
          record['created_at'] ??
          raw['updated_at'] ??
          raw['created_at'],
      ),
      status: statusKey.replaceAll('_', ' '),
      statusKey,
    };
  }

  private resolveStatusKey(
    record: Record<string, unknown>,
    raw: Record<string, unknown>,
    refundCount: number,
    refundAcceptStatus: number | null,
  ): string {
    const label = String(
      record['status_label'] ?? record['status'] ?? raw['status_label'] ?? raw['status'] ?? '',
    ).toLowerCase();

    if (label.includes('draft')) {
      return 'draft';
    }
    if (label.includes('paid') || label.includes('brand_paid')) {
      return 'paid';
    }
    if (refundAcceptStatus === 2 || label.includes('reject')) {
      return 'rejected';
    }
    if (refundAcceptStatus === 1 || label.includes('approv') || label.includes('refund_accepted')) {
      return 'approved';
    }
    if (
      refundCount > 0 ||
      refundAcceptStatus === 0 ||
      label.includes('review') ||
      label.includes('pending') ||
      label.includes('refund')
    ) {
      return 'under_review';
    }
    return 'submitted';
  }

  private formatSubmissionId(id: string): string {
    if (!id) {
      return '—';
    }
    if (/^sub-/i.test(id)) {
      return id.toUpperCase();
    }
    if (/^\d+$/.test(id)) {
      return `SUB-${id.padStart(4, '0')}`;
    }
    return id;
  }

  private formatWhen(value: unknown): string {
    if (value == null || value === '' || typeof value === 'object') {
      return '';
    }
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) {
      return '';
    }
    const day = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    const time = date
      .toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
      .toLowerCase();
    return `${day}, ${time}`;
  }

  private resolveImage(value: unknown): string | null {
    const raw = this.text(value, '');
    if (!raw) {
      return null;
    }
    if (/^https?:\/\//i.test(raw) || raw.startsWith('data:')) {
      return raw;
    }
    const base = environment.imageBaseUrl.replace(/\/?$/, '/');
    const folder = IMAGE_FOLDERS.PRODUCTS;
    return `${base}${folder}/${raw.replace(/^\//, '')}`;
  }

  private asRecord(value: unknown): Record<string, unknown> | null {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  }

  private text(value: unknown, fallback: string): string {
    if (value == null || value === '' || typeof value === 'object') {
      return fallback;
    }
    return String(value);
  }

  private readNumber(value: unknown, fallback: number): number {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  private readNullableNumber(value: unknown): number | null {
    if (value == null || value === '') {
      return null;
    }
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
}

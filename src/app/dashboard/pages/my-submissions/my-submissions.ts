import { CommonModule } from '@angular/common';
import {
  afterNextRender,
  Component,
  OnDestroy,
  OnInit,
  computed,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import {
  ENTITY_TYPE_IDS,
  getTokenFromLocalStorage,
  IMAGE_FOLDERS,
  ROUTES,
  STORAGE_KEYS,
} from '../../../../constants/app.constants';
import { environment } from '../../../../environments/environment';
import { Apiservice } from '../../../../services/apiservice';
import { readRoleId } from '../member/member-role';

type SubmissionStatus = 'submitted' | 'under_review' | 'approved' | 'rejected' | 'paid';

interface SubmissionRow {
  id: string | number;
  product_id: string | number;
  product_name: string;
  company_name: string;
  promoted_by: string;
  promoter_type: string;
  submission_channel: string;
  status: SubmissionStatus;
  created_on: string;
  updated_on: string;
  submission?: unknown;
  form_json?: unknown;
  refund_submission_id?: string | number | null;
  refund_submission?: unknown;
  refund_form_json?: unknown;
  refund_accept_reject_remark?: string;
  refund_screenshot?: string;
  refund_accept_reject_screenshot?: string;
  product_price?: number | null;
  less?: number | null;
  expected_price?: number | null;
}

interface DetailField {
  id: string;
  type: string;
  label: string;
  required: boolean;
  value: string;
  checked: boolean;
  imageUrl: string | null;
  linkUrl: string | null;
}

interface HistoryEvent {
  status: SubmissionStatus;
  at: string;
  note: string;
  remark?: string;
}

interface SubmissionProduct {
  id: string | number;
  name: string;
}

@Component({
  selector: 'app-my-submissions',
  imports: [CommonModule, FormsModule],
  templateUrl: './my-submissions.html',
  styleUrls: ['../company-portal/company-portal.css'],
})
export class MySubmissions implements OnInit, OnDestroy {
  query = '';
  statusFilter: 'all' | 'action' | SubmissionStatus = 'all';
  productFilter = 'all';

  readonly ready = signal(false);
  readonly isLoading = signal(true);
  readonly loadError = signal('');
  readonly rows = signal<SubmissionRow[]>([]);
  readonly products = signal<SubmissionProduct[]>([]);
  readonly counts = signal<Record<SubmissionStatus, number>>({
    submitted: 0,
    under_review: 0,
    approved: 0,
    rejected: 0,
    paid: 0,
  });

  page = 1;
  lastPage = 1;
  total = 0;
  perPage = 10;
  readonly selectedRow = signal<SubmissionRow | null>(null);
  readonly routeId = signal<string | null>(null);
  readonly showDetail = computed(() => this.selectedRow() != null || !!this.routeId());

  readonly statuses: { key: SubmissionStatus; label: string; badge: string }[] = [
    { key: 'submitted', label: 'Submitted', badge: 'cp-badge--submitted' },
    { key: 'under_review', label: 'Under review', badge: 'cp-badge--review' },
    { key: 'approved', label: 'Approved', badge: 'cp-badge--approved' },
    { key: 'rejected', label: 'Rejected', badge: 'cp-badge--rejected' },
    { key: 'paid', label: 'Refund paid', badge: 'cp-badge--paid' },
  ];

  private token = '';
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private started = false;
  private routeSub: Subscription | null = null;
  private syncingRoute = false;

  constructor(
    private api: Apiservice,
    private router: Router,
    private route: ActivatedRoute,
  ) {
    afterNextRender(() => {
      this.ready.set(true);
      this.start();
    });
  }

  ngOnInit(): void {}

  ngOnDestroy(): void {
    this.routeSub?.unsubscribe();
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
  }

  get showingFrom(): number {
    if (!this.total) {
      return 0;
    }
    return (this.page - 1) * this.perPage + 1;
  }

  get showingTo(): number {
    return Math.min(this.page * this.perPage, this.total);
  }

  private start(): void {
    if (typeof window === 'undefined' || this.started) {
      return;
    }
    this.started = true;

    if (readRoleId() !== ENTITY_TYPE_IDS.USER) {
      this.router.navigateByUrl('/');
      return;
    }

    const tokenObj = getTokenFromLocalStorage(STORAGE_KEYS.TOKEN_OBJ);
    this.token = tokenObj?.token || '';

    this.routeSub = this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      this.routeId.set(id);
      if (id) {
        this.loadDetail(id);
      } else if (!this.syncingRoute) {
        this.selectedRow.set(null);
        this.load(this.page);
      }
    });
  }

  countFor(key: SubmissionStatus): number {
    return this.counts()[key] ?? 0;
  }

  badgeFor(status: string): string {
    return this.statuses.find((item) => item.key === status)?.badge ?? '';
  }

  labelFor(status: string): string {
    return this.statuses.find((item) => item.key === status)?.label ?? status;
  }

  needsAction(row: SubmissionRow): boolean {
    // Member can re-apply after rejection.
    return row.status === 'rejected';
  }

  isViewOnly(row: SubmissionRow): boolean {
    return !this.needsAction(row);
  }

  promotedByLabel(row: SubmissionRow): string {
    return row.promoted_by?.trim() || '—';
  }

  promoterTypeLabel(row: SubmissionRow): string {
    return row.promoter_type?.trim() || '';
  }

  channelLabel(row: SubmissionRow): string {
    return row.submission_channel?.trim() || '—';
  }

  hasReview(row: SubmissionRow): boolean {
    return (
      row.refund_submission_id != null &&
      String(row.refund_submission_id) !== '' &&
      String(row.refund_submission_id) !== '0'
    );
  }

  openRow(row: SubmissionRow): void {
    if (this.needsAction(row)) {
      this.router.navigate(['/refundform', row.id]);
      return;
    }
    this.selectedRow.set(row);
    this.syncingRoute = true;
    this.router.navigate(['/', ROUTES.MY_SUBMISSIONS, row.id]).finally(() => {
      this.syncingRoute = false;
    });
  }

  closeDetail(): void {
    this.selectedRow.set(null);
    this.syncingRoute = true;
    this.router.navigate(['/', ROUTES.MY_SUBMISSIONS]).finally(() => {
      this.syncingRoute = false;
    });
  }

  fieldsFor(row: SubmissionRow): DetailField[] {
    return this.detailFields(row.submission, row.form_json);
  }

  reviewFieldsFor(row: SubmissionRow): DetailField[] {
    const refund = row.refund_submission;
    const submission =
      refund && typeof refund === 'object' && !Array.isArray(refund)
        ? (refund as Record<string, unknown>)['submission_text'] ??
          (refund as Record<string, unknown>)['submission'] ??
          refund
        : refund;
    return this.detailFields(submission, row.refund_form_json);
  }

  historyFor(row: SubmissionRow): HistoryEvent[] {
    const events: HistoryEvent[] = [];
    if (row.status === 'paid') {
      events.push({
        status: 'paid',
        at: row.updated_on || row.created_on,
        note: 'Under review → Refund paid by Company',
        remark: row.refund_accept_reject_remark || undefined,
      });
    } else if (row.status === 'rejected') {
      events.push({
        status: 'rejected',
        at: row.updated_on || row.created_on,
        note: 'Under review → Rejected by Company',
        remark: row.refund_accept_reject_remark || undefined,
      });
    } else if (row.status === 'under_review') {
      events.push({
        status: 'under_review',
        at: row.updated_on || row.created_on,
        note: 'Submitted → Under review by Company',
      });
    }
    events.push({
      status: 'submitted',
      at: row.created_on,
      note: 'Created by Member',
    });
    return events;
  }

  screenshotUrl(row: SubmissionRow): string | null {
    const screenshot = row.refund_screenshot || row.refund_accept_reject_screenshot;
    if (screenshot == null || screenshot === '') {
      return null;
    }
    const path = String(screenshot);
    if (/^https?:\/\//i.test(path)) {
      return path;
    }
    const base = environment.imageBaseUrl.endsWith('/')
      ? environment.imageBaseUrl
      : `${environment.imageBaseUrl}/`;
    if (path.startsWith('uploads/')) {
      return base.replace(/uploads\/?$/, '') + path;
    }
    return `${base}${IMAGE_FOLDERS.REFUNDS}/${path}`;
  }

  setStatus(key: SubmissionStatus): void {
    this.statusFilter = this.statusFilter === key ? 'all' : key;
    this.load(1);
  }

  onProductChange(): void {
    this.load(1);
  }

  onSearchChange(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.searchTimer = setTimeout(() => this.load(1), 300);
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.lastPage || page === this.page || this.isLoading()) {
      return;
    }
    this.load(page);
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

  formatWhen(value: string): string {
    if (!value) {
      return '—';
    }
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) {
      return value;
    }
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  private loadDetail(id: string): void {
    if (!this.token) {
      this.isLoading.set(false);
      this.loadError.set('Please log in to view submissions.');
      this.selectedRow.set(null);
      return;
    }

    if (!this.selectedRow() || String(this.selectedRow()!.id) !== String(id)) {
      this.isLoading.set(true);
    }
    this.loadError.set('');
    this.api.getUserOrderHistoryById(this.token, id).subscribe({
      next: (res: any) => {
        try {
          const payload = res?.data ?? res ?? {};
          const match = this.normalizeRow(payload);
          if (!match.id) {
            this.selectedRow.set(null);
            this.loadError.set('Submission not found.');
            if (!this.syncingRoute) {
              this.router.navigate(['/', ROUTES.MY_SUBMISSIONS]);
            }
            return;
          }
          this.selectedRow.set(match);
          this.loadError.set('');
        } catch (err) {
          this.selectedRow.set(null);
          this.loadError.set(err instanceof Error ? err.message : 'Failed to parse submission.');
        } finally {
          this.isLoading.set(false);
        }
      },
      error: (error: { error?: { message?: string }; message?: string }) => {
        this.selectedRow.set(null);
        this.isLoading.set(false);
        this.loadError.set(error?.error?.message || error?.message || 'Failed to load submission.');
      },
    });
  }

  private load(page: number, keepId: string | number | null = this.selectedRow()?.id ?? null): void {
    if (!this.token) {
      this.isLoading.set(false);
      this.loadError.set('Please log in to view submissions.');
      this.rows.set([]);
      return;
    }

    this.isLoading.set(true);
    this.loadError.set('');
    const apiStatus = this.mapStatusFilter(this.statusFilter);
    this.api
      .getUserOrderHistory(this.token, page, this.perPage, {
        search: this.query.trim() || undefined,
        status: apiStatus || undefined,
      })
      .subscribe({
        next: (res: any) => {
          try {
            const payload = res?.data ?? {};
            const items = Array.isArray(payload.data) ? payload.data : [];
            let mapped = items.map((row: any) => this.normalizeRow(row));
            if (this.productFilter !== 'all') {
              mapped = mapped.filter(
                (row: SubmissionRow) => String(row.product_id) === String(this.productFilter),
              );
            }
            if (this.statusFilter === 'action') {
              mapped = mapped.filter((row: SubmissionRow) => row.status === 'rejected');
            }
            this.rows.set(mapped);
            this.products.set(this.uniqueProducts(mapped, items));
            this.counts.set(this.countsFromSummary(payload.status_summary));
            const pagination = payload.pagination ?? {};
            this.page = Number(pagination.page ?? page);
            this.perPage = Number(pagination.per_page ?? this.perPage);
            this.total = Number(pagination.total ?? mapped.length);
            this.lastPage = Math.max(1, Number(pagination.total_pages ?? 1));
            if (this.routeId()) {
              this.selectedRow.set(
                this.rows().find((row) => String(row.id) === String(this.routeId())) ??
                  this.selectedRow(),
              );
            } else if (keepId != null) {
              this.selectedRow.set(
                this.rows().find((row) => String(row.id) === String(keepId)) ?? null,
              );
            } else {
              this.selectedRow.set(null);
            }
            this.loadError.set('');
          } catch (err) {
            this.rows.set([]);
            this.loadError.set(err instanceof Error ? err.message : 'Failed to parse submissions.');
          } finally {
            this.isLoading.set(false);
          }
        },
        error: (error: { error?: { message?: string }; message?: string }) => {
          this.rows.set([]);
          this.isLoading.set(false);
          this.loadError.set(
            error?.error?.message || error?.message || 'Failed to load submissions.',
          );
        },
      });
  }

  private mapStatusFilter(filter: string): string {
    switch (filter) {
      case 'submitted':
        return 'submitted';
      case 'under_review':
        return 'refund_pending';
      case 'paid':
      case 'approved':
        return 'refund_accepted';
      case 'rejected':
        return 'refund_rejected';
      default:
        return '';
    }
  }

  private countsFromSummary(summary: unknown): Record<SubmissionStatus, number> {
    const counts: Record<SubmissionStatus, number> = {
      submitted: 0,
      under_review: 0,
      approved: 0,
      rejected: 0,
      paid: 0,
    };
    if (!Array.isArray(summary)) {
      return counts;
    }
    for (const item of summary) {
      if (!item || typeof item !== 'object') {
        continue;
      }
      const key = String((item as { key?: unknown }).key || '');
      const count = Number((item as { count?: unknown }).count ?? 0);
      if (key === 'submitted') {
        counts.submitted = count;
      } else if (key === 'refund_pending') {
        counts.under_review = count;
      } else if (key === 'refund_accepted') {
        counts.paid = count;
      } else if (key === 'refund_rejected') {
        counts.rejected = count;
      }
    }
    return counts;
  }

  private uniqueProducts(mapped: SubmissionRow[], rawItems: any[]): SubmissionProduct[] {
    const map = new Map<string, SubmissionProduct>();
    for (const row of mapped) {
      const id = String(row.product_id || '');
      if (id && !map.has(id)) {
        map.set(id, { id: row.product_id, name: row.product_name || `Product ${id}` });
      }
    }
    for (const item of rawItems) {
      const product = item?.product ?? {};
      const id = String(product?.id ?? item?.product_id ?? '');
      const name = String(product?.name ?? item?.product_name ?? '');
      if (id && name && !map.has(id)) {
        map.set(id, { id, name });
      }
    }
    return Array.from(map.values());
  }

  private normalizeRow(row: any): SubmissionRow {
    const formSubmission = row?.form_submission ?? {};
    const product = row?.product ?? {};
    const refund = row?.refund_submission ?? null;
    const rawStatus = String(row?.status || formSubmission?.status || 'submitted').toLowerCase();
    const status = this.mapUiStatus(rawStatus, row?.refund_accept_status ?? refund?.accept_status);

    return {
      id: row?.id ?? row?.submission_id ?? formSubmission?.id ?? '',
      product_id: row?.product_id ?? product?.id ?? '',
      product_name: String(row?.product_name || product?.name || ''),
      company_name: String(row?.company_name || product?.company_name || ''),
      promoted_by: String(row?.promoted_by || product?.promoted_by_name || '').trim(),
      promoter_type: String(row?.promoter_type || product?.promoted_by_type || '').trim(),
      submission_channel: String(
        row?.submission_channel ||
          ((row?.promoter_type || product?.promoted_by_type) === 'mediator' ? 'Mediator' : 'Direct'),
      ).trim(),
      status,
      created_on: String(row?.created_on || formSubmission?.created_on || ''),
      updated_on: String(row?.updated_on || formSubmission?.updated_on || ''),
      submission: row?.submission ?? formSubmission?.submission,
      form_json: row?.form_json ?? formSubmission?.form_json,
      refund_submission_id: row?.refund_submission_id ?? refund?.id ?? null,
      refund_submission: refund,
      refund_form_json: row?.refund_form_json,
      refund_accept_reject_remark: String(
        row?.refund_accept_reject_remark || row?.refund_remark || refund?.accept_reject_remark || '',
      ),
      refund_screenshot: String(
        row?.refund_screenshot ||
          row?.refund_image ||
          row?.refund_accept_reject_screenshot ||
          refund?.accept_reject_screenshot ||
          '',
      ),
      refund_accept_reject_screenshot: String(
        row?.refund_accept_reject_screenshot ||
          row?.refund_screenshot ||
          row?.refund_image ||
          refund?.accept_reject_screenshot ||
          '',
      ),
      product_price: row?.product_price ?? null,
      less: row?.less ?? null,
      expected_price: row?.expected_price ?? null,
    };
  }

  private mapUiStatus(rawStatus: string, refundAcceptStatus: unknown): SubmissionStatus {
    const accept =
      refundAcceptStatus == null || refundAcceptStatus === ''
        ? null
        : Number(refundAcceptStatus);
    if (rawStatus.includes('accept') || rawStatus === 'paid' || accept === 1) {
      return 'paid';
    }
    if (rawStatus.includes('reject') || accept === 2) {
      return 'rejected';
    }
    if (rawStatus.includes('pending') || rawStatus.includes('review') || accept === 0) {
      return 'under_review';
    }
    if (rawStatus.includes('approv')) {
      return 'approved';
    }
    return 'submitted';
  }

  private detailFields(submission: unknown, formJson: unknown): DetailField[] {
    const answers = this.parseObject(submission);
    const answersByLabel = this.indexAnswersByLabel(answers);
    const elements = this.parseElements(formJson);
    if (elements.length) {
      const fields = elements
        .filter(
          (element) =>
            !['heading', 'divider', 'button', 'paragraph', 'html', 'section'].includes(
              element.type,
            ),
        )
        .map((element) => {
          const answer = this.resolveAnswer(answers, answersByLabel, element.id, element.label);
          const value = this.answerValue(answer);
          const answerType =
            answer && typeof answer === 'object' && answer !== null && 'type' in answer
              ? String((answer as { type?: unknown }).type || '')
              : '';
          const type = element.type || answerType || 'text';
          const label = element.label || this.answerLabel(answer) || element.id;
          return {
            id: element.id,
            type,
            label,
            required: !!element.required,
            value,
            checked: value === 'true' || value === '1' || value === 'yes',
            imageUrl: this.resolveFormImageUrl(type, element.id, label, value),
            linkUrl: this.resolveFieldLinkUrl(element.id, label, type, value),
          };
        });
      if (fields.every((field) => !field.value) && Object.keys(answers).length) {
        return this.fieldsFromAnswers(answers);
      }
      return fields;
    }
    return this.fieldsFromAnswers(answers);
  }

  private fieldsFromAnswers(answers: Record<string, unknown>): DetailField[] {
    return Object.entries(answers).map(([id, answer]) => {
      const value = this.answerValue(answer);
      const answerType =
        answer && typeof answer === 'object' && answer !== null && 'type' in answer
          ? String((answer as { type?: unknown }).type || '')
          : '';
      const type = answerType || 'text';
      const label = this.answerLabel(answer) || id;
      return {
        id,
        type,
        label,
        required: false,
        value,
        checked: false,
        imageUrl: this.resolveFormImageUrl(type, id, label, value),
        linkUrl: this.resolveFieldLinkUrl(id, label, type, value),
      };
    });
  }

  private indexAnswersByLabel(answers: Record<string, unknown>): Map<string, unknown> {
    const map = new Map<string, unknown>();
    for (const answer of Object.values(answers)) {
      const label = this.normalizeLabel(this.answerLabel(answer));
      if (label && !map.has(label)) {
        map.set(label, answer);
      }
    }
    return map;
  }

  private resolveAnswer(
    answers: Record<string, unknown>,
    answersByLabel: Map<string, unknown>,
    id: string,
    label: string,
  ): unknown {
    if (answers[id] != null) {
      return answers[id];
    }
    const normalized = this.normalizeLabel(label);
    if (normalized && answersByLabel.has(normalized)) {
      return answersByLabel.get(normalized);
    }
    return null;
  }

  private normalizeLabel(label: string | undefined): string {
    return String(label || '')
      .toLowerCase()
      .replace(/[\[\]()]/g, ' ')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private isReviewLinkField(id: string, label: string): boolean {
    const hay = `${id} ${label}`.toLowerCase().replace(/[_-]+/g, ' ');
    return /review\s*link/.test(hay);
  }

  private resolveFieldLinkUrl(
    id: string,
    label: string,
    type: string,
    value: string,
  ): string | null {
    const trimmed = String(value || '').trim();
    if (!trimmed || trimmed === '—') {
      return null;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    const kind = String(type || '').toLowerCase();
    if (
      (this.isReviewLinkField(id, label) || kind === 'url' || kind === 'link') &&
      /^[\w.-]+\.[a-z]{2,}([/?#].*)?$/i.test(trimmed)
    ) {
      return `https://${trimmed}`;
    }
    return null;
  }

  private resolveFormImageUrl(
    type: string,
    id: string,
    label: string,
    value: string,
  ): string | null {
    const trimmed = String(value || '').trim();
    if (!trimmed || trimmed === '—') {
      return null;
    }
    if (this.isReviewLinkField(id, label)) {
      return null;
    }
    const kind = String(type || '').toLowerCase();
    const looksLikeImage =
      kind.includes('image') ||
      kind === 'file' ||
      kind === 'image_upload' ||
      /image_upload|photo|screenshot|image/i.test(id) ||
      /\.(png|jpe?g|gif|webp|bmp|svg)(\?\S*)?$/i.test(trimmed);
    if (!looksLikeImage) {
      return null;
    }
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('data:')) {
      return trimmed;
    }
    const apiBase = environment.apiBaseUrl.endsWith('/')
      ? environment.apiBaseUrl
      : `${environment.apiBaseUrl}/`;
    const imageBase = environment.imageBaseUrl.endsWith('/')
      ? environment.imageBaseUrl
      : `${environment.imageBaseUrl}/`;
    const normalized = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
    const uploadsMatch = normalized.match(/(?:^|\/)(uploads\/.+)$/i);
    if (uploadsMatch?.[1]) {
      return `${apiBase}${uploadsMatch[1]}`;
    }
    if (normalized.includes('/')) {
      return `${imageBase}${normalized.replace(/^uploads\//i, '')}`;
    }
    return `${imageBase}${IMAGE_FOLDERS.FORM_IMAGES}/${normalized}`;
  }

  private parseObject(value: unknown): Record<string, unknown> {
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
          ? (parsed as Record<string, unknown>)
          : {};
      } catch {
        return {};
      }
    }
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    return {};
  }

  private parseElements(
    value: unknown,
  ): { id: string; type: string; label: string; required: boolean }[] {
    let parsed: unknown = value;
    if (typeof value === 'string') {
      try {
        parsed = JSON.parse(value);
      } catch {
        return [];
      }
    }
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const element = item as Record<string, unknown>;
        return {
          id: String(element['id'] ?? ''),
          type: String(element['type'] ?? 'text'),
          label: String(element['label'] ?? ''),
          required: element['required'] === true,
        };
      })
      .filter((element) => element.id);
  }

  private answerValue(answer: unknown): string {
    if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
      const value = (answer as Record<string, unknown>)['value'];
      if (Array.isArray(value)) {
        return value.join(', ');
      }
      return value == null ? '' : String(value);
    }
    return answer == null ? '' : String(answer);
  }

  private answerLabel(answer: unknown): string {
    if (answer && typeof answer === 'object' && !Array.isArray(answer)) {
      return String((answer as Record<string, unknown>)['label'] ?? '');
    }
    return '';
  }
}

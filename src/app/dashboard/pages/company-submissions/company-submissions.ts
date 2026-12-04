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

type SubmissionStatus = 'submitted' | 'under_review' | 'approved' | 'rejected' | 'paid';

interface SubmissionRow {
  id: string | number;
  product_id: string | number;
  promote_id?: string | number;
  product_name: string;
  company_name: string;
  promoted_by: string;
  promoter_type: string;
  submission_channel: string;
  revo_user_name: string;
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
  selector: 'app-company-submissions',
  imports: [CommonModule, FormsModule],
  templateUrl: './company-submissions.html',
  styleUrls: ['../company-portal/company-portal.css'],
})
export class CompanySubmissions implements OnInit, OnDestroy {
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
  pendingAction: 'accept' | 'reject' | null = null;
  reviewRemark = '';
  reviewImageFile: File | null = null;
  reviewImagePreview: string | null = null;
  reviewSubmitting = false;
  feedback = '';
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
  private role: number | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private started = false;
  private routeSub: Subscription | null = null;
  private syncingRoute = false;

  get isMediator(): boolean {
    return this.role === ENTITY_TYPE_IDS.MEDIATOR;
  }

  get workspaceLede(): string {
    return this.isMediator ? 'Submissions in Partner Hub' : 'Submissions in Brand Center';
  }

  get reviewerLabel(): string {
    return this.isMediator ? 'Mediator' : 'Company';
  }

  constructor(
    private api: Apiservice,
    private router: Router,
    private route: ActivatedRoute,
  ) {
    // Mount the data view only after the client render pass so SSR/hydration
    // cannot leave a disconnected DOM shell stuck on “Loading…”.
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
    this.role = Number.isFinite(role) ? role : null;
    if (role !== ENTITY_TYPE_IDS.COMPANY && role !== ENTITY_TYPE_IDS.MEDIATOR) {
      this.router.navigate(['/']);
      return;
    }

    this.routeSub = this.route.paramMap.subscribe((params) => {
      const nextId = params.get('id');
      const id = nextId && nextId.trim() !== '' ? nextId.trim() : null;
      this.routeId.set(id);
      if (id) {
        this.loadDetail(id);
      } else {
        this.selectedRow.set(null);
        this.pendingAction = null;
        this.load(this.page || 1);
      }
    });
  }

  ngOnDestroy(): void {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.routeSub?.unsubscribe();
    this.clearReviewImage();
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
    if (row.status !== 'under_review') {
      return false;
    }
    const type = row.promoter_type.trim().toLowerCase();
    if (this.isMediator) {
      // Mediator reviews mediator-promoted refunds only.
      return type === 'mediator' || type === '';
    }
    // Company reviews company-promoted refunds only (not mediator-promoted).
    if (type === 'mediator') {
      return false;
    }
    // "Company", empty (legacy rows), or Direct channel → company-owned promote.
    return type === 'company' || type === '' || row.submission_channel.trim().toLowerCase() === 'direct';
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
    return row.refund_submission_id != null && String(row.refund_submission_id) !== '' && String(row.refund_submission_id) !== '0';
  }

  openRow(row: SubmissionRow): void {
    this.pendingAction = null;
    this.reviewRemark = '';
    this.feedback = '';
    this.selectedRow.set(row);
    this.syncingRoute = true;
    this.router.navigate(['/', ROUTES.SUBMISSIONS, row.id]).finally(() => {
      this.syncingRoute = false;
    });
  }

  closeDetail(): void {
    this.pendingAction = null;
    this.reviewRemark = '';
    this.feedback = '';
    this.selectedRow.set(null);
    this.syncingRoute = true;
    this.router.navigate(['/', ROUTES.SUBMISSIONS]).finally(() => {
      this.syncingRoute = false;
    });
  }

  fieldsFor(row: SubmissionRow): DetailField[] {
    return this.detailFields(row.submission, row.form_json);
  }

  reviewFieldsFor(row: SubmissionRow): DetailField[] {
    return this.detailFields(row.refund_submission, row.refund_form_json);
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
          const answer = this.resolveAnswer(
            answers,
            answersByLabel,
            element.id,
            element.label,
          );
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
      // Older submissions used dynamic field ids; fall back to raw answers if schema ids miss.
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
    for (const [answerLabel, answer] of answersByLabel.entries()) {
      if (
        (normalized.includes('order id') && answerLabel.includes('order id')) ||
        (normalized.includes('order amount') &&
          (answerLabel.includes('order amt') || answerLabel.includes('order amount'))) ||
        (normalized.includes('reviewer') && answerLabel.includes('reviewer')) ||
        (normalized.includes('deal type') && answerLabel.includes('deal type')) ||
        (normalized.includes('image') && answerLabel.includes('image')) ||
        (normalized === 'less' && answerLabel === 'less')
      ) {
        return answer;
      }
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
    // Review link is always a URL — never render it as an image preview.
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

  historyFor(row: SubmissionRow): HistoryEvent[] {
    const events: HistoryEvent[] = [];
    if (row.status === 'paid') {
      events.push({
        status: 'paid',
        at: row.updated_on || row.created_on,
        note: `Under review → Refund paid by ${this.reviewerLabel}`,
        remark: row.refund_accept_reject_remark || undefined,
      });
    } else if (row.status === 'rejected') {
      events.push({
        status: 'rejected',
        at: row.updated_on || row.created_on,
        note: `Under review → Rejected by ${this.reviewerLabel}`,
        remark: row.refund_accept_reject_remark || undefined,
      });
    } else if (row.status === 'under_review') {
      events.push({
        status: 'under_review',
        at: row.updated_on || row.created_on,
        note: `Submitted → Under review by ${this.reviewerLabel}`,
      });
    }
    events.push({
      status: 'submitted',
      at: row.created_on,
      note: 'Created by Member',
    });
    return events;
  }

  beginReview(action: 'accept' | 'reject'): void {
    this.pendingAction = action;
    this.reviewRemark = '';
    this.clearReviewImage();
    this.feedback = '';
  }

  cancelReview(): void {
    if (this.reviewSubmitting) {
      return;
    }
    this.pendingAction = null;
    this.reviewRemark = '';
    this.clearReviewImage();
  }

  onReviewImageSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    this.clearReviewImage();
    this.reviewImageFile = file;
    this.reviewImagePreview = file ? URL.createObjectURL(file) : null;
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

  submitReview(): void {
    const row = this.selectedRow();
    if (!row || !this.pendingAction || !this.token) {
      return;
    }
    const remark = this.reviewRemark.trim();
    if (!remark) {
      this.feedback = 'Please add a reason.';
      return;
    }
    if (this.pendingAction === 'accept' && !this.reviewImageFile) {
      this.feedback = 'Please add a screenshot.';
      return;
    }
    const refundId = row.refund_submission_id;
    if (refundId == null || refundId === '') {
      this.feedback = 'Refund submission not found.';
      return;
    }

    const payload = new FormData();
    payload.append('id', String(row.id));
    payload.append('form_submission_id', String(row.id));
    payload.append('remark', remark);
    payload.append('status', this.pendingAction === 'accept' ? '1' : '2');
    if (this.pendingAction === 'accept' && this.reviewImageFile) {
      payload.append('image', this.reviewImageFile);
    }

    this.reviewSubmitting = true;
    const accept = this.isMediator
      ? this.api.acceptRefundSubmissionMediator.bind(this.api)
      : this.api.acceptRefundSubmission.bind(this.api);
    const reject = this.isMediator
      ? this.api.rejectRefundSubmissionMediator.bind(this.api)
      : this.api.rejectRefundSubmission.bind(this.api);
    const request =
      this.pendingAction === 'accept' ? accept(this.token, payload) : reject(this.token, payload);

    request.subscribe({
      next: () => {
        this.feedback =
          this.pendingAction === 'accept' ? 'Refund marked paid.' : 'Refund rejected.';
        this.pendingAction = null;
        this.reviewRemark = '';
        this.clearReviewImage();
        this.reviewSubmitting = false;
        if (this.routeId()) {
          this.loadDetail(String(row.id));
        } else {
          this.load(this.page, row.id);
        }
      },
      error: (error: { error?: { message?: string }; message?: string }) => {
        this.reviewSubmitting = false;
        this.feedback =
          error?.error?.message || error?.message || 'Could not update this submission.';
      },
    });
  }

  setStatus(key: 'all' | 'action' | SubmissionStatus): void {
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

    // Keep current detail visible while refreshing after accept/reject.
    if (!this.selectedRow() || String(this.selectedRow()!.id) !== String(id)) {
      this.isLoading.set(true);
    }
    this.loadError.set('');
    this.fetchSubmissions(1, 1, { id }).subscribe({
      next: (res: any) => {
        try {
          const payload = res?.data ?? {};
          const items = Array.isArray(payload.data) ? payload.data : [];
          const match = items
            .map((row: any) => this.normalizeRow(row))
            .find((row: SubmissionRow) => String(row.id) === String(id));
          if (!match) {
            this.selectedRow.set(null);
            this.loadError.set('Submission not found.');
            if (!this.syncingRoute) {
              this.router.navigate(['/', ROUTES.SUBMISSIONS]);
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
    this.fetchSubmissions(page, this.perPage, {
      product_id: this.productFilter,
      status: this.statusFilter,
      q: this.query.trim(),
    }).subscribe({
      next: (res: any) => {
        try {
          const payload = res?.data ?? {};
          const items = Array.isArray(payload.data) ? payload.data : [];
          this.rows.set(items.map((row: any) => this.normalizeRow(row)));
          this.products.set(Array.isArray(payload.products) ? payload.products : []);
          const counts = payload.counts ?? {};
          this.counts.set({
            submitted: Number(counts.submitted ?? 0),
            under_review: Number(counts.under_review ?? 0),
            approved: Number(counts.approved ?? 0),
            rejected: Number(counts.rejected ?? 0),
            paid: Number(counts.paid ?? 0),
          });
          const pagination = payload.pagination ?? {};
          this.page = Number(pagination.page ?? page);
          this.perPage = Number(pagination.per_page ?? this.perPage);
          this.total = Number(pagination.total ?? items.length);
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
        this.loadError.set(error?.error?.message || error?.message || 'Failed to load submissions.');
      },
    });
  }

  private fetchSubmissions(
    page: number,
    perPage: number,
    filters?: { product_id?: string; status?: string; q?: string; id?: string | number },
  ) {
    if (this.isMediator) {
      return this.api.getMediatorSubmissions(this.token, page, perPage, filters);
    }
    return this.api.getCompanySubmissions(this.token, page, perPage, filters);
  }

  private clearReviewImage(): void {
    if (this.reviewImagePreview) {
      URL.revokeObjectURL(this.reviewImagePreview);
    }
    this.reviewImageFile = null;
    this.reviewImagePreview = null;
  }

  private normalizeRow(row: any): SubmissionRow {
    const status = String(row?.status || 'submitted').toLowerCase() as SubmissionStatus;
    return {
      id: row?.id ?? '',
      product_id: row?.product_id ?? '',
      promote_id: row?.promote_id,
      product_name: String(row?.product_name || ''),
      company_name: String(row?.company_name || ''),
      promoted_by: String(row?.promoted_by || '').trim(),
      promoter_type: String(row?.promoter_type || '').trim(),
      submission_channel: String(row?.submission_channel || '').trim(),
      revo_user_name: String(row?.revo_user_name || ''),
      status: ['submitted', 'under_review', 'approved', 'rejected', 'paid'].includes(status)
        ? status
        : 'submitted',
      created_on: String(row?.created_on || ''),
      updated_on: String(row?.updated_on || ''),
      submission: row?.submission,
      form_json: row?.form_json,
      refund_submission_id: row?.refund_submission_id ?? null,
      refund_submission: row?.refund_submission,
      refund_form_json: row?.refund_form_json,
      refund_accept_reject_remark: String(row?.refund_accept_reject_remark || ''),
      refund_screenshot: String(row?.refund_screenshot || row?.refund_accept_reject_screenshot || ''),
      refund_accept_reject_screenshot: String(
        row?.refund_accept_reject_screenshot || row?.refund_screenshot || '',
      ),
      product_price: row?.product_price ?? null,
      less: row?.less ?? null,
      expected_price: row?.expected_price ?? null,
    };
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

  private parseElements(value: unknown): { id: string; type: string; label: string; required: boolean }[] {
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
